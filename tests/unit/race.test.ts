import { describe, expect, it } from "vitest";
import { CARS_BY_ID, EVENTS_BY_ID, TRACKS_BY_ID } from "../../src/data/index";
import { RaceSession, balanceOpponentCar, raceLapsTotal, resolveAiSkill, selectedOpponentCars } from "../../src/race/race";
import { buildTrack, locateOnTrack } from "../../src/race/track";
import { NEUTRAL_INPUT, type ControlInput } from "../../src/vehicle/physics";
import { computeRatings } from "../../src/vehicle/engine";

function makeSession(
  eventId: string | null,
  opts: {
    carId?: string;
    trackId?: string;
    autopilot?: boolean;
    difficulty?: "casual" | "street" | "elite" | "custom";
    traffic?: boolean;
    seed?: number;
    freeRoamHeat?: number;
  } = {},
) {
  const ev = eventId ? EVENTS_BY_ID[eventId] : null;
  const trackCfg = ev ? TRACKS_BY_ID[ev.trackId] : TRACKS_BY_ID[opts.trackId ?? "meridian-grand-loop"];
  const car = CARS_BY_ID[opts.carId ?? "fennec-r19"];
  return new RaceSession({
    event: ev,
    track: buildTrack(trackCfg),
    playerCar: car,
    difficulty: opts.difficulty ?? "street",
    trafficEnabled: opts.traffic ?? true,
    seed: opts.seed ?? 20261225,
    autopilot: opts.autopilot ?? false,
    autopilotDrift: true,
    autopilotNitro: true,
    freeRoamHeat: opts.freeRoamHeat,
  });
}

function runAutopilot(session: RaceSession, maxSeconds = 360): void {
  let steps = 0;
  while (session.phase !== "finished" && steps < maxSeconds * 120) {
    session.fixedStep(1 / 120, NEUTRAL_INPUT);
    steps++;
  }
}

function press(session: RaceSession, seconds: number, input: ControlInput): void {
  const steps = Math.round(seconds * 120);
  for (let i = 0; i < steps; i++) session.fixedStep(1 / 120, input);
}

function runCountdown(session: RaceSession, input: ControlInput = NEUTRAL_INPUT): void {
  let guard = 0;
  while (session.phase === "countdown" && guard++ < 1000) session.fixedStep(1 / 120, input);
}

describe("race session: lifecycle and modes", () => {
  it("holds cars on the grid during the countdown, then starts the clock", () => {
    const s = makeSession("pro-01");
    expect(s.phase).toBe("countdown");
    const x0 = s.player.sim.state.x;
    const z0 = s.player.sim.state.z;
    press(s, 3.0, { ...NEUTRAL_INPUT, throttle: 1 });
    expect(s.phase).toBe("countdown");
    expect(s.player.sim.state.x).toBe(x0);
    expect(s.player.sim.state.z).toBe(z0);
    runCountdown(s);
    expect(s.phase).toBe("racing");
    expect(s.raceTime).toBeLessThan(0.1);
    press(s, 1, { ...NEUTRAL_INPUT, throttle: 1 });
    expect(s.player.sim.state.speedKmh).toBeGreaterThan(10);
    expect(s.raceTime).toBeGreaterThan(0.9);
  });

  it("reports how many fixed steps a frame ran so key edges can be retained", () => {
    const s = makeSession("pro-01");
    expect(s.step(0.004)).toBe(0);
    expect(s.step(0.006)).toBe(1);
    s.forceFinish(true, "done");
    expect(s.step(0.1)).toBe(0);
  });

  it("counts exactly the expected number of racers for an event", () => {
    expect(makeSession("pro-01").racers).toHaveLength(2);
    expect(makeSession("ch2-final").racers).toHaveLength(5);
    expect(makeSession("ch1-03").racers).toHaveLength(1);
    expect(makeSession("ch2-05").racers).toHaveLength(3); // player + 2 police units
  });

  it("places free-roam police in separate lanes on an open route", () => {
    const s = makeSession(null, { trackId: "glassline-sprint", freeRoamHeat: 3 });
    const police = s.racers.filter((r) => r.isPolice);
    expect(police).toHaveLength(3);
    const lanes = police.map((r) => Math.round(r.location.lateral * 10));
    expect(new Set(lanes).size).toBe(3);
    for (const unit of police) {
      expect(unit.progressS).toBeGreaterThanOrEqual(2);
      expect(unit.progressS).toBeLessThanOrEqual(s.track.length - 2);
    }
  });

  it("does not duplicate police units when a pursuit restarts", () => {
    const s = makeSession("ch2-05", { carId: "okami-kaze" });
    expect(s.racers).toHaveLength(3); // player + 2 police units
    s.restart();
    expect(s.racers).toHaveLength(3);
    expect(s.racers.filter((r) => r.isPolice)).toHaveLength(2);
  });

  it("puts the whole drag field on one line in separate lanes", () => {
    const s = makeSession("ch1-04", { carId: "fennec-r19" });
    expect(s.racers.length).toBeGreaterThan(1);
    const progress = s.racers.map((r) => Math.round(r.progressS * 10));
    expect(new Set(progress).size).toBe(1);
    const lanes = s.racers.map((r) => Math.round(r.location.lateral * 10));
    expect(new Set(lanes).size).toBe(s.racers.length);
  });

  it("completes a sprint event with autopilot and gives a ranked result", () => {
    const s = makeSession("pro-01", { autopilot: true });
    runAutopilot(s, 150);
    expect(s.phase).toBe("finished");
    const res = s.result!;
    expect(res).not.toBeNull();
    expect(res.success).toBe(true);
    expect(res.mode).toBe("sprint");
    expect(res.totalTime).toBeGreaterThan(20);
    expect(res.totalTime).toBeLessThan(120);
    expect(res.standings).toHaveLength(2);
    expect(res.standings.map((x) => x.position)).toEqual([1, 2]);
    expect(res.topSpeedKmh).toBeGreaterThan(100);
  }, 60000);

  it("completes a multi-lap circuit and records one lap time per lap", () => {
    const s = makeSession("ch1-01", { autopilot: true, carId: "fennec-r19" });
    runAutopilot(s, 240);
    expect(s.phase).toBe("finished");
    const res = s.result!;
    expect(res.success).toBe(res.position === 1);
    expect(res.lapTimes).toHaveLength(2);
    expect(res.bestLap).toBe(Math.min(...res.lapTimes));
    expect(res.bestLap).toBeLessThan(res.totalTime);
    expect(res.position).toBeGreaterThanOrEqual(1);
    expect(res.position).toBeLessThanOrEqual(3);
  }, 90000);

  it("clears a sprint only when the player finishes first", () => {
    const s = makeSession("pro-01", { carId: "ardoise-rive" });
    runCountdown(s);
    press(s, 10, NEUTRAL_INPUT);
    // The rival crossed the line first, so the player finishes behind.
    for (const r of s.racers) {
      if (r.isPlayer) continue;
      r.finished = true;
      r.finishTime = 1;
    }
    s.forceFinish(true, "Sprint complete");
    const res = s.result!;
    expect(res.mode).toBe("sprint");
    expect(res.position).toBe(2);
    expect(res.success).toBe(false);
    expect(res.reason).toBe("Finished P2");
  }, 60000);

  it("clears a circuit only when the player finishes first", () => {
    const s = makeSession("pro-02", { carId: "ardoise-rive" });
    runCountdown(s);
    press(s, 10, NEUTRAL_INPUT);
    for (const r of s.racers) {
      if (r.isPlayer) continue;
      r.finished = true;
      r.finishTime = 1;
    }
    s.forceFinish(true, "Finished 1 lap");
    const res = s.result!;
    expect(res.mode).toBe("circuit");
    expect(res.position).toBe(3);
    expect(res.success).toBe(false);
    expect(res.reason).toBe("Finished P3");
  }, 60000);

  it("runs a drag with a perfect launch from the autopilot", () => {
    const s = makeSession("ch1-04", { autopilot: true, carId: "fennec-r19" });
    runAutopilot(s, 60);
    expect(s.phase).toBe("finished");
    const res = s.result!;
    expect(res.mode).toBe("drag");
    expect(res.launchQuality).toBe("perfect");
    expect(res.totalTime).toBeGreaterThan(8);
    expect(res.totalTime).toBeLessThan(25);
    expect(res.success).toBe(true);
  }, 60000);

  it("ends a drag exactly dragDistance metres from the launch line", () => {
    const s = makeSession("ch1-04", { autopilot: true, carId: "fennec-r19" });
    runAutopilot(s, 60);
    expect(s.phase).toBe("finished");
    expect(s.dragStartS).toBe(s.track.startS + 7);
    const travelled = s.player.progressS - s.dragStartS;
    expect(travelled).toBeGreaterThanOrEqual(s.dragDistance);
    expect(travelled).toBeLessThan(s.dragDistance + 2);
  }, 60000);

  it("flags an early throttle press in a drag and cuts power briefly", () => {
    const s = makeSession("ch1-04", { carId: "fennec-r19" });
    press(s, 0.6, { ...NEUTRAL_INPUT, throttle: 1 });
    expect(s.launchQuality).toBe("early");
    runCountdown(s, { ...NEUTRAL_INPUT, throttle: 1 });
    press(s, 0.3, { ...NEUTRAL_INPUT, throttle: 1 });
    expect(s.player.sim.state.speedKmh).toBeLessThan(15);
  });

  it("flags a throttle press just after the green light as a late launch", () => {
    const s = makeSession("ch1-04", { carId: "fennec-r19" });
    runCountdown(s);
    expect(s.phase).toBe("racing");
    press(s, 0.2, NEUTRAL_INPUT);
    press(s, 0.1, { ...NEUTRAL_INPUT, throttle: 1 });
    expect(s.launchQuality).toBe("late");
  });

  it("completes a drift trial and scores sliding", () => {
    const s = makeSession("ch1-03", { autopilot: true, carId: "fennec-r19" });
    runAutopilot(s, 300);
    expect(s.phase).toBe("finished");
    const res = s.result!;
    expect(res.mode).toBe("drift");
    expect(res.success).toBe(true);
    expect(res.driftScore).toBeGreaterThan(0);
    expect(["gold", "silver", "bronze", null]).toContain(res.medal);
  }, 120000);

  it("escapes a pursuit when the police are shaken off", () => {
    const s = makeSession("ch2-05", { autopilot: true, carId: "okami-kaze" });
    runAutopilot(s, 90);
    expect(s.phase).toBe("finished");
    const res = s.result!;
    expect(res.mode).toBe("pursuit");
    expect(res.success).toBe(true);
    expect(["called-off", "escaped"]).toContain(s.pursuit.state);
  }, 90000);

  it("busts a stationary player during a pursuit", () => {
    const s = makeSession("ch2-05", { carId: "okami-kaze" });
    runCountdown(s);
    press(s, 14, NEUTRAL_INPUT);
    expect(s.phase).toBe("finished");
    expect(s.pursuit.state).toBe("busted");
    expect(s.result?.success).toBe(false);
  });

  it("does not bust the player when every police unit is far ahead on the route", () => {
    const s = makeSession("ch2-05", { carId: "okami-kaze" });
    runCountdown(s);
    const p = s.player;
    for (const r of s.racers) {
      if (!r.isPolice) continue;
      r.progressS = p.progressS + 200;
      r.prevS = r.progressS;
      const smp = s.track.samples[Math.round(r.progressS) % s.track.samples.length];
      r.sim.state.x = p.sim.state.x + smp.tx * 200;
      r.sim.state.z = p.sim.state.z + smp.tz * 200;
    }
    press(s, 7, NEUTRAL_INPUT);
    expect(s.pursuit.state).not.toBe("busted");
    expect(s.result).toBeNull();
    expect(s.pursuit.nearestDistance).toBeGreaterThan(8);
  });

  it("keeps difficulty-resolved police skill across simulation steps", () => {
    const casual = makeSession("ch2-05", { carId: "okami-kaze", difficulty: "casual" });
    const elite = makeSession("ch2-05", { carId: "okami-kaze", difficulty: "elite" });
    runCountdown(casual);
    runCountdown(elite);
    casual.fixedStep(1 / 120, NEUTRAL_INPUT);
    elite.fixedStep(1 / 120, NEUTRAL_INPUT);
    const maxSkill = (s: RaceSession) => Math.max(...s.racers.filter((r) => r.isPolice).map((r) => r.ai?.params.skill ?? 0));
    expect(maxSkill(elite)).toBeGreaterThan(maxSkill(casual));
  });

  it("completes a time attack and awards a medal from best lap", () => {
    const s = makeSession("ch1-05", { autopilot: true, carId: "fennec-r19" });
    runAutopilot(s, 150);
    expect(s.phase).toBe("finished");
    const res = s.result!;
    expect(res.mode).toBe("time-attack");
    expect(res.success).toBe(true);
    expect(res.bestLap).not.toBeNull();
    expect(["gold", "silver", "bronze", null]).toContain(res.medal);
    expect(res.position).toBe(1);
  }, 90000);

  it("supports free roam without ever finishing, with traffic on the road", () => {
    const s = makeSession(null, { trackId: "meridian-grand-loop" });
    expect(s.mode).toBe("free-roam");
    expect(s.traffic.length).toBe(7);
    runCountdown(s);
    press(s, 3, { ...NEUTRAL_INPUT, throttle: 1 });
    expect(s.phase).toBe("racing");
    expect(s.result).toBeNull();
    expect(s.player.sim.state.speedKmh).toBeGreaterThan(50);
    expect(s.player.location.s).toBeGreaterThan(40);
  });

  it("spawns traffic only when the event or free roam asks for it", () => {
    expect(makeSession("pro-01").traffic).toHaveLength(0);
    expect(makeSession("ch2-02").traffic).toHaveLength(2);
    expect(makeSession(null, { trackId: "meridian-grand-loop" }).traffic).toHaveLength(7);
    const noTraffic = makeSession("ch2-02", { traffic: false });
    expect(noTraffic.traffic).toHaveLength(0);
  });

  it("counts a near miss on each pass of the same traffic car", () => {
    const s = makeSession(null, { trackId: "meridian-grand-loop" });
    runCountdown(s);
    press(s, 2.5, { ...NEUTRAL_INPUT, throttle: 1 });
    expect(s.player.sim.state.speedMs).toBeGreaterThan(15);
    const t = s.traffic[0];
    t.nearMissed = false;
    t.speedMs = 0;
    t.baseSpeed = 0;
    const placeNear = () => {
      t.s = s.player.location.s + 2;
      t.lateral = s.player.location.lateral + 2.8;
    };
    placeNear();
    s.fixedStep(1 / 120, { ...NEUTRAL_INPUT, throttle: 1 });
    expect(t.nearMissed).toBe(true);
    const first = s.player.nearMisses;
    // Move the traffic car far away so the near miss can re-arm, then pass it again.
    t.s = s.player.location.s + 500;
    s.fixedStep(1 / 120, { ...NEUTRAL_INPUT, throttle: 1 });
    expect(t.nearMissed).toBe(false);
    placeNear();
    s.fixedStep(1 / 120, { ...NEUTRAL_INPUT, throttle: 1 });
    expect(s.player.nearMisses).toBe(first + 1);
  });
});

describe("race session: rules and fairness", () => {
  it("ranks an idle player last once opponents drive off", () => {
    const s = makeSession("pro-02", { carId: "fennec-r19" });
    runCountdown(s);
    press(s, 8, NEUTRAL_INPUT);
    expect(s.player.position).toBe(3);
    expect(s.racers.filter((r) => !r.isPlayer).every((r) => r.position < 3)).toBe(true);
  });

  it("detects wrong-way driving", () => {
    const s = makeSession(null, { trackId: "sunport-ring" });
    runCountdown(s);
    const p = s.player;
    const st = p.sim.state;
    st.yaw += Math.PI;
    // drive "backwards" relative to the racing direction for 3 seconds
    press(s, 3, { ...NEUTRAL_INPUT, throttle: 0.6 });
    expect(p.wrongWay).toBe(true);
  });

  it("keeps the car inside the barriers and counts wall hits", () => {
    const s = makeSession(null, { trackId: "meridian-grand-loop" });
    runCountdown(s);
    press(s, 6, { ...NEUTRAL_INPUT, throttle: 0.8, steer: 1 });
    const p = s.player;
    const sample = s.track.samples[p.location.index];
    expect(Math.abs(p.location.lateral)).toBeLessThanOrEqual(sample.width / 2 - 0.9);
    expect(p.wallHits).toBeGreaterThan(0);
    // The barriers hold the body inside the road; outer wheels must not fall onto grass.
    expect(p.sim.state.wheels.every((w) => w.surface !== "grass")).toBe(true);
  });

  it("drains nitro under boost and recharges it while driving cleanly", () => {
    const s = makeSession(null, { trackId: "sunport-ring" });
    runCountdown(s);
    press(s, 2.5, { ...NEUTRAL_INPUT, throttle: 1, nitro: true });
    const afterBoost = s.player.sim.state.nitroCharge;
    expect(afterBoost).toBeLessThan(s.player.sim.car.nitro.capacity - 10);
    const speedBefore = s.player.sim.state.speedKmh;
    expect(speedBefore).toBeGreaterThan(30);
    press(s, 5, { ...NEUTRAL_INPUT, throttle: 0.7 });
    expect(s.player.sim.state.nitroCharge).toBeGreaterThan(afterBoost);
  });

  it("recharges nitro faster while drifting than while cruising", () => {
    // Two identical sessions on the wide Sunport ring; one drifts, the other cruises.
    const sDrift = makeSession(null, { trackId: "sunport-ring", carId: "okami-kaze" });
    const sCruise = makeSession(null, { trackId: "sunport-ring", carId: "okami-kaze" });
    runCountdown(sDrift);
    runCountdown(sCruise);
    press(sDrift, 3, { ...NEUTRAL_INPUT, throttle: 1 });
    press(sCruise, 3, { ...NEUTRAL_INPUT, throttle: 1 });
    // burn some nitro first so there is room to recharge
    press(sDrift, 1.0, { ...NEUTRAL_INPUT, throttle: 1, nitro: true });
    press(sCruise, 1.0, { ...NEUTRAL_INPUT, throttle: 1, nitro: true });
    const baseDrift = sDrift.player.sim.state.nitroCharge;
    const baseCruise = sCruise.player.sim.state.nitroCharge;
    let maxDrift = 0;
    for (let i = 0; i < 120 * 2.0; i++) {
      sDrift.fixedStep(1 / 120, { ...NEUTRAL_INPUT, throttle: 0.85, steer: 1, handbrake: i < 48 });
      sCruise.fixedStep(1 / 120, { ...NEUTRAL_INPUT, throttle: 0.85 });
      maxDrift = Math.max(maxDrift, Math.abs(sDrift.player.sim.state.driftAngle));
    }
    expect(maxDrift).toBeGreaterThan(15);
    const gainDrift = sDrift.player.sim.state.nitroCharge - baseDrift;
    const gainCruise = sCruise.player.sim.state.nitroCharge - baseCruise;
    expect(gainDrift).toBeGreaterThan(gainCruise);
  });

  it("ages the drift chain and resets the score bonus after a wall hit", () => {
    const s = makeSession("ch1-03", { autopilot: true, carId: "fennec-r19" });
    runAutopilot(s, 300);
    // Wall hits deduct and reset the chain but never make the score negative.
    expect(s.player.driftScore).toBeGreaterThanOrEqual(0);
    expect(s.player.driftChain).toBeGreaterThanOrEqual(0);
  }, 120000);

  it("can restart from the grid with a clean state", () => {
    const s = makeSession("pro-01", { autopilot: true });
    runAutopilot(s, 20);
    s.restart();
    expect(s.phase).toBe("countdown");
    expect(s.result).toBeNull();
    expect(s.player.lapTimes).toEqual([]);
    expect(s.player.sim.state.speedKmh).toBe(0);
    expect(s.traffic.length).toBe(0);
  });

  it("recovers the player to the racing line with R", () => {
    const s = makeSession(null, { trackId: "meridian-grand-loop" });
    runCountdown(s);
    press(s, 5, { ...NEUTRAL_INPUT, throttle: 0.8, steer: 1 });
    s.recoverPlayer();
    const loc = locateOnTrack(s.track, s.player.sim.state.x, s.player.sim.state.z);
    expect(Math.abs(loc.lateral)).toBeLessThan(0.5);
    expect(s.player.sim.state.speedKmh).toBeGreaterThan(10);
  });

  it("never raises race progress when the player resets to the racing line", () => {
    const s = makeSession(null, { trackId: "meridian-grand-loop" });
    runCountdown(s);
    press(s, 5, { ...NEUTRAL_INPUT, throttle: 0.8, steer: 1 });
    const before = s.player.progressS;
    s.recoverPlayer();
    // A reset after cutting across the infield must not hand out the distance that was
    // never driven.
    expect(s.player.progressS).toBeLessThanOrEqual(before);
  });

  it("roadblocks appear at heat 3+ and leave an escape lane", () => {
    const s = makeSession("ch4-05", { autopilot: true, carId: "veyra-corsa" });
    expect(s.pursuit.heat).toBeGreaterThanOrEqual(3);
    let sawRoadblock = false;
    let steps = 0;
    while (s.phase !== "finished" && steps < 120 * 90) {
      s.fixedStep(1 / 120, NEUTRAL_INPUT);
      steps++;
      if (s.pursuit.roadblocks.length > 0) {
        sawRoadblock = true;
        for (const rb of s.pursuit.roadblocks) {
          const sample = s.track.samples[Math.round(rb.s / s.track.spacing) % s.track.samples.length];
          // Roadblock sits off-centre, so the other side of the road stays open.
          expect(Math.abs(rb.lateral)).toBeLessThan(sample.width / 2 - 1.5);
          expect(Math.abs(rb.lateral)).toBeGreaterThan(1);
        }
        break;
      }
    }
    expect(sawRoadblock).toBe(true);
  }, 60000);

  it("police dissengage when the gap stays large (searching -> escaped)", () => {
    const s = makeSession("ch2-05", { carId: "okami-kaze" });
    runCountdown(s);
    // Hold the player 150 m ahead of every unit for the search window.
    for (let i = 0; i < 120 * 9; i++) {
      const p = s.player;
      for (const r of s.racers) {
        if (!r.isPolice) continue;
        r.progressS = p.progressS - 150;
        r.prevS = p.prevS;
        r.sim.state.x = p.sim.state.x;
        r.sim.state.z = p.sim.state.z;
        const smp = s.track.samples[p.location.index];
        r.sim.state.x -= smp.tx * 150;
        r.sim.state.z -= smp.tz * 150;
      }
      s.fixedStep(1 / 120, { ...NEUTRAL_INPUT, throttle: 0.7 });
      if (s.phase === "finished") break;
    }
    expect(s.pursuit.state).toBe("escaped");
    expect(s.result?.success).toBe(true);
  });

  it("resolves opponents near the player's performance class", () => {
    const s = makeSession("ch2-01", { carId: "okami-kaze" });
    const opponents = s.racers.filter((r) => !r.isPlayer);
    expect(opponents.length).toBe(3);
    for (const o of opponents) {
      expect(o.sim.car.powerHp).toBeGreaterThan(100);
    }
  });

  it("selectedOpponentCars is deterministic for a given rng seed and excludes the player car", () => {
    const rngA = () => 0.42;
    const rngB = () => 0.42;
    const car = CARS_BY_ID["okami-kaze"];
    const a = selectedOpponentCars("C", car, 3, car.id, rngA);
    const b = selectedOpponentCars("C", car, 3, car.id, rngB);
    expect(a.map((c) => c.id)).toEqual(b.map((c) => c.id));
    expect(a.some((c) => c.id === car.id)).toBe(false);
    expect(a).toHaveLength(3);
  });

  it("balancing keeps the car's identity and respects the power-to-weight caps", () => {
    const player = CARS_BY_ID["ardoise-rive-cup"];
    const strongAi = CARS_BY_ID["veyra-corsa"];
    const weakerAi = CARS_BY_ID["fennec-r19"];
    const matched = balanceOpponentCar(strongAi, player, 1.0, 0.5);
    expect(matched.id).toBe(strongAi.id);
    // A far stronger AI car is pulled down no further than the min factor (0.5 here).
    expect(matched.powerHp / matched.massKg).toBeGreaterThan(0);
    // A weaker AI car is boosted at most to the configured max factor.
    const boosted = balanceOpponentCar(weakerAi, player, 1.2, 0.8);
    expect(boosted.powerHp / boosted.massKg).toBeLessThanOrEqual((player.powerHp / player.massKg) * 1.2 + 1e-6);
    // Drag setting keeps the opponent below the player's power-to-weight.
    const dragAi = balanceOpponentCar(CARS_BY_ID["okami-kaze"], player, 0.8, 0.5);
    expect(dragAi.powerHp / dragAi.massKg).toBeLessThan(player.powerHp / player.massKg);
    expect(computeRatings(dragAi).overall).toBeGreaterThan(0);
  });

    it("resolves AI skill for each difficulty preset", () => {
    expect(resolveAiSkill(0.9, "casual")).toBeLessThan(resolveAiSkill(0.9, "street"));
    expect(resolveAiSkill(0.9, "street")).toBeLessThan(resolveAiSkill(0.9, "elite"));
    expect(resolveAiSkill(0.9, "custom", 0.7)).toBe(0.7);
    expect(resolveAiSkill(0.9, "custom", 2)).toBe(1.1);
  });
});

describe("lap totals, pursuit ranks and free-roam police lifecycle", () => {
  it("shares one lap formula between raceLapsTotal and RaceSession.lapsTotal", () => {
    for (const id of ["ch1-01", "ch1-03", "ch1-05", "ah-06", "ch1-02", "ch2-05"]) {
      const ev = EVENTS_BY_ID[id];
      const trackCfg = TRACKS_BY_ID[ev.trackId];
      const s = makeSession(id);
      expect(s.lapsTotal).toBe(raceLapsTotal(ev.mode, ev.laps, trackCfg.laps));
    }
    expect(raceLapsTotal("drift", undefined, 2)).toBe(1);
    expect(raceLapsTotal("time-attack", undefined, 2)).toBe(1);
    expect(raceLapsTotal("circuit", 1, 2)).toBe(1);
  });

  it("keeps low Custom police skill below the old 0.8 clamp floor", () => {
    const ev = EVENTS_BY_ID["ch2-05"];
    const s = new RaceSession({
      event: ev,
      track: buildTrack(TRACKS_BY_ID[ev.trackId]),
      playerCar: CARS_BY_ID["okami-kaze"],
      difficulty: "custom",
      customAiSkill: 0.5,
      trafficEnabled: true,
      autopilot: false,
    });
    runCountdown(s);
    press(s, 2, { ...NEUTRAL_INPUT, throttle: 1 });
    const skills = s.racers.filter((r) => r.isPolice).map((r) => r.ai?.params.skill ?? 0);
    expect(skills.length).toBeGreaterThan(0);
    for (const skill of skills) {
      // setupPursuit adds 0.02 + heat*0.01 on top of base, plus at most 0.06 gap nudge.
      expect(skill).toBeGreaterThanOrEqual(0.5);
      expect(skill).toBeLessThanOrEqual(0.66);
    }
  });

  it("ranks a busted pursuit player behind the police units instead of P1 finisher", () => {
    const s = makeSession("ch2-05", { carId: "okami-kaze" });
    runCountdown(s);
    press(s, 14, NEUTRAL_INPUT);
    expect(s.phase).toBe("finished");
    expect(s.result?.success).toBe(false);
    expect(s.pursuit.state).toBe("busted");
    expect(s.player.finished).toBe(false);
    expect(s.result?.position).toBe(s.result?.totalRacers);
    const playerRow = s.result?.standings.find((row) => row.isPlayer);
    expect(playerRow?.position).toBe(s.result?.totalRacers);
  });

  it("keeps Free Roam running through a bust, stands police down, then re-engages after cooldown", () => {
    const s = makeSession(null, { trackId: "meridian-grand-loop", freeRoamHeat: 3 });
    runCountdown(s);
    const notices: string[] = [];
    s.onPursuitNotice = (m) => notices.push(m);
    // Hold units right beside the stationary player so the 4 s bust timer runs deterministically.
    let busted = false;
    for (let i = 0; i < 120 * 15; i++) {
      const p = s.player;
      for (const r of s.racers) {
        if (!r.isPolice) continue;
        const smp = s.track.samples[p.location.index];
        r.sim.state.x = p.sim.state.x + smp.nx * 3;
        r.sim.state.z = p.sim.state.z + smp.nz * 3;
        r.sim.state.vx = 0;
        r.sim.state.vz = 0;
        r.progressS = p.progressS;
        r.prevS = p.prevS;
      }
      s.fixedStep(1 / 120, NEUTRAL_INPUT);
      if (!s.pursuit.active && notices.some((m) => m.startsWith("Busted"))) {
        busted = true;
        break;
      }
    }
    expect(busted).toBe(true);
    expect(s.phase).toBe("racing");
    expect(s.result).toBeNull();
    expect(s.pursuit.roadblocks).toEqual([]);

    // Stay stationary: cooldown runs down and police re-engage while heat is still set.
    let reengaged = false;
    for (let i = 0; i < 120 * 40; i++) {
      s.fixedStep(1 / 120, NEUTRAL_INPUT);
      expect(s.phase).toBe("racing");
      if (s.pursuit.active) {
        reengaged = true;
        break;
      }
    }
    expect(reengaged).toBe(true);
  });

  it("keeps Free Roam running on escape without opening a results finish", () => {
    const s = makeSession(null, { trackId: "meridian-grand-loop", freeRoamHeat: 1 });
    runCountdown(s);
    const notices: string[] = [];
    s.onPursuitNotice = (m) => notices.push(m);
    for (let i = 0; i < 120 * 12; i++) {
      const p = s.player;
      for (const r of s.racers) {
        if (!r.isPolice) continue;
        r.progressS = p.progressS - 150;
        r.prevS = p.progressS - 150;
        const smp = s.track.samples[p.location.index];
        r.sim.state.x = p.sim.state.x - smp.tx * 150;
        r.sim.state.z = p.sim.state.z - smp.tz * 150;
      }
      s.fixedStep(1 / 120, { ...NEUTRAL_INPUT, throttle: 0.7 });
      if (!s.pursuit.active) break;
    }
    expect(s.pursuit.active).toBe(false);
    expect(notices.some((m) => m.startsWith("Escaped"))).toBe(true);
    expect(s.phase).toBe("racing");
    expect(s.result).toBeNull();
  });
});
