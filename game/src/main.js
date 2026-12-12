(function (global) {
  "use strict";

  var Lanterndeep = (global.Lanterndeep = global.Lanterndeep || {});

  var STEP_DURATION = 0.125;
  var LANTERN_RADIUS = 3.85;
  var PULSE_MAX_RADIUS = 6.8;
  var PULSE_SPEED = 11.5;

  var canvas = document.getElementById("gameCanvas");
  var renderer = Lanterndeep.Renderer.create(canvas);
  var LAYOUT = renderer.LAYOUT;

  var heldKeys = {};
  var queuedDir = null;

  var state = {
    mode: "TITLE", // "TITLE" | "PLAYING" | "LEVEL_CLEAR" | "VICTORY"
    levelIndex: 0,
    maze: null,
    player: {
      x: 1,
      y: 1,
      fromX: 1,
      fromY: 1,
      renderX: 1,
      renderY: 1,
      facingX: 1,
      facingY: 0,
      moving: false,
      moveProgress: 0
    },
    path: [],
    steps: 0,
    elapsed: 0,
    collectedShards: 0,
    gateOpen: false,
    pulsesLeft: 0,
    pulseCooldown: 0,
    pulseWaves: [],
    particles: [],
    ripples: [],
    bannerText: "",
    bannerSubtext: "",
    bannerTimer: 0,
    bannerDuration: 3.8,
    hoverButton: null,
    time: 0,
    campaign: {
      totalTime: 0,
      totalSteps: 0,
      totalShards: 0,
      totalExploration: 0
    }
  };

  function spawnParticles(x, y, count, colorTemplate, speedMin, speedMax, sizeMin, sizeMax, lifeMax) {
    for (var i = 0; i < count; i++) {
      var ang = Math.random() * Math.PI * 2;
      var spd = speedMin + Math.random() * (speedMax - speedMin);
      state.particles.push({
        x: x + 0.5,
        y: y + 0.5,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: sizeMin + Math.random() * (sizeMax - sizeMin),
        life: lifeMax * (0.55 + Math.random() * 0.45),
        maxLife: lifeMax,
        color: colorTemplate
      });
    }
  }

  function showBanner(title, subtext, duration) {
    state.bannerText = title;
    state.bannerSubtext = subtext;
    state.bannerDuration = duration || 3.8;
    state.bannerTimer = state.bannerDuration;
  }

  function loadLevel(index, keepMode) {
    state.levelIndex = Math.max(0, Math.min(Lanterndeep.LEVELS.length - 1, index));
    var config = Lanterndeep.LEVELS[state.levelIndex];
    state.maze = Lanterndeep.Maze.generate(config, 0);

    state.player.x = state.maze.start.x;
    state.player.y = state.maze.start.y;
    state.player.fromX = state.maze.start.x;
    state.player.fromY = state.maze.start.y;
    state.player.renderX = state.maze.start.x;
    state.player.renderY = state.maze.start.y;
    state.player.facingX = 1;
    state.player.facingY = 0;
    state.player.moving = false;
    state.player.moveProgress = 0;

    state.path = [];
    state.steps = 0;
    state.elapsed = 0;
    state.collectedShards = 0;
    state.gateOpen = false;
    state.pulsesLeft = config.pulses;
    state.pulseCooldown = 0;
    state.pulseWaves = [];
    state.particles = [];
    state.ripples = [];
    state.bannerTimer = 0;
    queuedDir = null;

    Lanterndeep.Maze.updateVisibility(state.maze, state.player.x, state.player.y, LANTERN_RADIUS);
    renderer.resetCamera();

    if (!keepMode) {
      state.mode = "PLAYING";
      showBanner(
        "DEPTH " + config.roman + " · " + config.name.toUpperCase(),
        "Gather " + config.shards + " Ember Shards hidden in dead ends to unseal the Cyan Gate.",
        3.2
      );
    }
  }

  function resetCampaign() {
    state.campaign.totalTime = 0;
    state.campaign.totalSteps = 0;
    state.campaign.totalShards = 0;
    state.campaign.totalExploration = 0;
    loadLevel(0, false);
  }

  function tryMove(dx, dy) {
    if (state.mode !== "PLAYING" || state.player.moving) return false;

    state.player.facingX = dx;
    state.player.facingY = dy;

    var nx = state.player.x + dx;
    var ny = state.player.y + dy;

    if (
      nx < 0 ||
      ny < 0 ||
      nx >= state.maze.cols ||
      ny >= state.maze.rows ||
      state.maze.grid[ny][nx] === 1
    ) {
      Lanterndeep.Audio.playBlocked();
      return false;
    }

    state.player.fromX = state.player.x;
    state.player.fromY = state.player.y;
    state.player.x = nx;
    state.player.y = ny;
    state.player.moving = true;
    state.player.moveProgress = 0;
    state.steps++;

    Lanterndeep.Audio.playStep();

    state.ripples.push({
      x: state.player.fromX,
      y: state.player.fromY,
      radius: 0.14,
      alpha: 0.72
    });

    return true;
  }

  function onArriveTile(x, y) {
    var maze = state.maze;

    // Check Ember Shard collection
    for (var i = 0; i < maze.shards.length; i++) {
      var sh = maze.shards[i];
      if (!sh.collected && sh.x === x && sh.y === y) {
        sh.collected = true;
        sh.discovered = true;
        state.collectedShards++;

        Lanterndeep.Audio.playShard(state.collectedShards, maze.shards.length);
        spawnParticles(x, y, 22, "rgba(255, 198, 86, ALPHA)", 0.9, 2.8, 1.8, 3.8, 0.75);

        if (state.collectedShards >= maze.shards.length && !state.gateOpen) {
          state.gateOpen = true;
          maze.explored[maze.exit.y][maze.exit.x] = true;
          Lanterndeep.Audio.playDoorOpen();
          spawnParticles(
            maze.exit.x,
            maze.exit.y,
            32,
            "rgba(88, 252, 232, ALPHA)",
            1.0,
            3.4,
            2.0,
            4.2,
            1.1
          );
          showBanner(
            "THE CYAN EXIT GATE HAS UNSEALED",
            "All Ember Shards gathered — follow the cyan beacon to the portal!",
            4.6
          );
        }
        break;
      }
    }

    // Check Exit Gate clear condition
    if (state.gateOpen && x === maze.exit.x && y === maze.exit.y) {
      state.path = [];
      state.campaign.totalTime += state.elapsed;
      state.campaign.totalSteps += state.steps;
      state.campaign.totalShards += state.collectedShards;
      state.campaign.totalExploration += Lanterndeep.Maze.getExplorationPercent(maze);

      if (state.levelIndex >= Lanterndeep.LEVELS.length - 1) {
        state.mode = "VICTORY";
        Lanterndeep.Audio.playVictory();
      } else {
        state.mode = "LEVEL_CLEAR";
        Lanterndeep.Audio.playLevelClear();
      }
    }
  }

  function triggerRevealPulse() {
    if (state.mode !== "PLAYING") return;
    if (state.pulsesLeft <= 0 || state.pulseCooldown > 0) {
      Lanterndeep.Audio.playBlocked();
      return;
    }

    state.pulsesLeft--;
    state.pulseCooldown = 0.65;

    state.pulseWaves.push({
      x: state.player.renderX,
      y: state.player.renderY,
      radius: 0.4,
      maxRadius: PULSE_MAX_RADIUS
    });

    Lanterndeep.Audio.playPulse();
    spawnParticles(
      state.player.renderX,
      state.player.renderY,
      26,
      "rgba(84, 248, 224, ALPHA)",
      1.4,
      4.2,
      1.6,
      3.2,
      0.85
    );
  }

  function getHeldDirection() {
    if (heldKeys.KeyW || heldKeys.ArrowUp) return { dx: 0, dy: -1 };
    if (heldKeys.KeyS || heldKeys.ArrowDown) return { dx: 0, dy: 1 };
    if (heldKeys.KeyA || heldKeys.ArrowLeft) return { dx: -1, dy: 0 };
    if (heldKeys.KeyD || heldKeys.ArrowRight) return { dx: 1, dy: 0 };
    return null;
  }

  function getCanvasCoords(event) {
    var rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * LAYOUT.width,
      y: ((event.clientY - rect.top) / rect.height) * LAYOUT.height
    };
  }

  function hitRect(pt, rect) {
    return pt.x >= rect.x && pt.x <= rect.x + rect.w && pt.y >= rect.y && pt.y <= rect.y + rect.h;
  }

  function detectHoverButton(pt) {
    var btns = LAYOUT.buttons;
    if (state.mode === "TITLE") {
      if (hitRect(pt, btns.startAction)) return "startAction";
      return null;
    }
    if (state.mode === "LEVEL_CLEAR" || state.mode === "VICTORY") {
      if (hitRect(pt, btns.modalPrimary)) return "modalPrimary";
      if (hitRect(pt, btns.modalSecondary)) return "modalSecondary";
      return null;
    }
    if (hitRect(pt, btns.pulse)) return "pulse";
    if (hitRect(pt, btns.restart)) return "restart";
    if (hitRect(pt, btns.mute)) return "mute";
    return null;
  }

  function handleMouseMove(event) {
    var pt = getCanvasCoords(event);
    state.hoverButton = detectHoverButton(pt);

    if (state.hoverButton) {
      canvas.style.cursor = "pointer";
      return;
    }

    if (state.mode === "PLAYING") {
      var tileHit = renderer.screenToTile(state.maze, pt.x, pt.y);
      canvas.style.cursor = tileHit ? "crosshair" : "default";
    } else {
      canvas.style.cursor = "default";
    }
  }

  function handleMouseDown(event) {
    if (event.button !== 0) return;
    var pt = getCanvasCoords(event);
    var btn = detectHoverButton(pt);

    if (state.mode === "TITLE") {
      if (btn === "startAction") {
        Lanterndeep.Audio.playClick();
        resetCampaign();
      }
      return;
    }

    if (state.mode === "LEVEL_CLEAR") {
      if (btn === "modalPrimary") {
        Lanterndeep.Audio.playClick();
        loadLevel(state.levelIndex + 1, false);
      } else if (btn === "modalSecondary") {
        Lanterndeep.Audio.playClick();
        // Roll back stats from this stage before replaying it
        state.campaign.totalTime -= state.elapsed;
        state.campaign.totalSteps -= state.steps;
        state.campaign.totalShards -= state.collectedShards;
        state.campaign.totalExploration -= Lanterndeep.Maze.getExplorationPercent(state.maze);
        loadLevel(state.levelIndex, false);
      }
      return;
    }

    if (state.mode === "VICTORY") {
      if (btn === "modalPrimary") {
        Lanterndeep.Audio.playClick();
        resetCampaign();
      } else if (btn === "modalSecondary") {
        Lanterndeep.Audio.playClick();
        state.mode = "TITLE";
        loadLevel(0, true);
      }
      return;
    }

    // Playing mode sidebar quick buttons
    if (btn === "pulse") {
      triggerRevealPulse();
      return;
    }
    if (btn === "restart") {
      Lanterndeep.Audio.playClick();
      loadLevel(state.levelIndex, false);
      return;
    }
    if (btn === "mute") {
      Lanterndeep.Audio.toggleMute();
      return;
    }

    // Click-to-pathfind on main maze viewport or parchment minimap
    var target = renderer.screenToTile(state.maze, pt.x, pt.y);
    if (target) {
      var route = Lanterndeep.Maze.findPath(
        state.maze,
        state.player.x,
        state.player.y,
        target.x,
        target.y,
        true
      );
      if (route.length > 0) {
        state.path = route;
        Lanterndeep.Audio.playClick();
      } else {
        Lanterndeep.Audio.playBlocked();
      }
    }
  }

  function handleKeyDown(event) {
    var code = event.code;

    if (
      code === "ArrowUp" ||
      code === "ArrowDown" ||
      code === "ArrowLeft" ||
      code === "ArrowRight" ||
      code === "Space"
    ) {
      event.preventDefault();
    }

    if (code === "KeyM") {
      Lanterndeep.Audio.toggleMute();
      return;
    }

    if (state.mode === "TITLE") {
      if (code === "Enter" || code === "Space") {
        Lanterndeep.Audio.playClick();
        resetCampaign();
      }
      return;
    }

    if (state.mode === "LEVEL_CLEAR") {
      if (code === "Enter" || code === "Space") {
        Lanterndeep.Audio.playClick();
        loadLevel(state.levelIndex + 1, false);
      } else if (code === "KeyR") {
        Lanterndeep.Audio.playClick();
        state.campaign.totalTime -= state.elapsed;
        state.campaign.totalSteps -= state.steps;
        state.campaign.totalShards -= state.collectedShards;
        state.campaign.totalExploration -= Lanterndeep.Maze.getExplorationPercent(state.maze);
        loadLevel(state.levelIndex, false);
      }
      return;
    }

    if (state.mode === "VICTORY") {
      if (code === "Enter" || code === "Space") {
        Lanterndeep.Audio.playClick();
        resetCampaign();
      }
      return;
    }

    // Playing mode keys
    if (code === "KeyR") {
      Lanterndeep.Audio.playClick();
      loadLevel(state.levelIndex, false);
      return;
    }

    if (code === "Space") {
      if (!event.repeat) {
        triggerRevealPulse();
      }
      return;
    }

    var dirMap = {
      KeyW: { dx: 0, dy: -1 },
      ArrowUp: { dx: 0, dy: -1 },
      KeyS: { dx: 0, dy: 1 },
      ArrowDown: { dx: 0, dy: 1 },
      KeyA: { dx: -1, dy: 0 },
      ArrowLeft: { dx: -1, dy: 0 },
      KeyD: { dx: 1, dy: 0 },
      ArrowRight: { dx: 1, dy: 0 }
    };

    if (dirMap[code]) {
      heldKeys[code] = true;
      queuedDir = dirMap[code];
      state.path = []; // Manual keyboard movement overrides auto-pathing
    }
  }

  function handleKeyUp(event) {
    if (heldKeys[event.code]) {
      delete heldKeys[event.code];
    }
  }

  function handleBlur() {
    heldKeys = {};
    queuedDir = null;
  }

  function update(dt) {
    state.time += dt;

    if (state.bannerTimer > 0) {
      state.bannerTimer = Math.max(0, state.bannerTimer - dt);
    }

    if (state.pulseCooldown > 0) {
      state.pulseCooldown = Math.max(0, state.pulseCooldown - dt);
    }

    // Update ambient / effect particles
    for (var i = state.particles.length - 1; i >= 0; i--) {
      var p = state.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      p.life -= dt;
      if (p.life <= 0) {
        state.particles.splice(i, 1);
      }
    }

    // Update footstep ripples
    for (var r = state.ripples.length - 1; r >= 0; r--) {
      var rip = state.ripples[r];
      rip.radius += dt * 0.7;
      rip.alpha -= dt * 1.25;
      if (rip.alpha <= 0) {
        state.ripples.splice(r, 1);
      }
    }

    // Decay tile pulse glow across the maze
    var maze = state.maze;
    for (var y = 0; y < maze.rows; y++) {
      for (var x = 0; x < maze.cols; x++) {
        if (maze.pulseGlow[y][x] > 0) {
          maze.pulseGlow[y][x] = Math.max(0, maze.pulseGlow[y][x] - dt * 0.24);
        }
      }
    }

    // Advance active Reveal Pulse waves
    for (var w = state.pulseWaves.length - 1; w >= 0; w--) {
      var wave = state.pulseWaves[w];
      wave.radius += PULSE_SPEED * dt;
      Lanterndeep.Maze.revealCircle(maze, wave.x, wave.y, wave.radius, 1.0);
      if (wave.radius >= wave.maxRadius) {
        state.pulseWaves.splice(w, 1);
      }
    }

    if (state.mode !== "PLAYING") return;

    state.elapsed += dt;

    // Subtle rising ember sparks from nearby uncollected shards
    if (Math.random() < dt * 7) {
      for (var s = 0; s < maze.shards.length; s++) {
        var sh = maze.shards[s];
        if (!sh.collected && maze.explored[sh.y][sh.x] && Math.random() < 0.35) {
          state.particles.push({
            x: sh.x + 0.35 + Math.random() * 0.3,
            y: sh.y + 0.45,
            vx: (Math.random() - 0.5) * 0.28,
            vy: -0.45 - Math.random() * 0.45,
            size: 1.4 + Math.random() * 1.4,
            life: 0.75,
            maxLife: 0.75,
            color: "rgba(255, 204, 102, ALPHA)"
          });
        }
      }
    }

    // Subtle cyan portal motes when exit is unlocked
    if (state.gateOpen && Math.random() < dt * 9) {
      state.particles.push({
        x: maze.exit.x + 0.3 + Math.random() * 0.4,
        y: maze.exit.y + 0.55,
        vx: (Math.random() - 0.5) * 0.35,
        vy: -0.55 - Math.random() * 0.5,
        size: 1.5 + Math.random() * 1.6,
        life: 0.85,
        maxLife: 0.85,
        color: "rgba(92, 252, 234, ALPHA)"
      });
    }

    // Smooth step interpolation
    if (state.player.moving) {
      state.player.moveProgress += dt / STEP_DURATION;
      if (state.player.moveProgress >= 1) {
        state.player.moving = false;
        state.player.moveProgress = 0;
        state.player.renderX = state.player.x;
        state.player.renderY = state.player.y;
        Lanterndeep.Maze.updateVisibility(maze, state.player.x, state.player.y, LANTERN_RADIUS);
        onArriveTile(state.player.x, state.player.y);
      } else {
        var t = state.player.moveProgress;
        var eased = t * (2 - t); // Smooth ease-out
        state.player.renderX = state.player.fromX + (state.player.x - state.player.fromX) * eased;
        state.player.renderY = state.player.fromY + (state.player.y - state.player.fromY) * eased;
        Lanterndeep.Maze.updateVisibility(
          maze,
          state.player.renderX,
          state.player.renderY,
          LANTERN_RADIUS
        );
      }
    }

    // Start next step if idle
    if (!state.player.moving && state.mode === "PLAYING") {
      var nextDir = queuedDir || getHeldDirection();
      queuedDir = null;

      if (nextDir) {
        tryMove(nextDir.dx, nextDir.dy);
      } else if (state.path.length > 0) {
        var nextTile = state.path.shift();
        var dx = nextTile.x - state.player.x;
        var dy = nextTile.y - state.player.y;
        if (Math.abs(dx) + Math.abs(dy) === 1) {
          if (!tryMove(dx, dy)) {
            state.path = [];
          }
        } else {
          state.path = [];
        }
      }
    }
  }

  // Bind listeners
  canvas.addEventListener("mousemove", handleMouseMove);
  canvas.addEventListener("mousedown", handleMouseDown);
  window.addEventListener("keydown", handleKeyDown);
  window.addEventListener("keyup", handleKeyUp);
  window.addEventListener("blur", handleBlur);

  // Screenshot staging: ?shot=play|gate|start|win renders a deterministic
  // mid-run scene (real game state, no compositing) for the entry photos.
  function stageShot(name) {
    function walkTo(tx, ty, stopShort) {
      var route = Lanterndeep.Maze.findPath(
        state.maze, state.maze.start.x, state.maze.start.y, tx, ty, false
      );
      var end = Math.max(0, route.length - 1 - (stopShort || 0));
      for (var i = 0; i <= end; i++) {
        Lanterndeep.Maze.updateVisibility(state.maze, route[i].x, route[i].y, LANTERN_RADIUS);
      }
      var spot = route[end] || state.maze.start;
      state.player.x = spot.x;
      state.player.y = spot.y;
      state.player.fromX = spot.x;
      state.player.fromY = spot.y;
      state.player.renderX = spot.x;
      state.player.renderY = spot.y;
      Lanterndeep.Maze.updateVisibility(state.maze, spot.x, spot.y, LANTERN_RADIUS);
      renderer.resetCamera();
      return route;
    }
    if (name === "play") {
      loadLevel(1, false);
      var first = state.maze.shards[0];
      walkTo(first.x, first.y, 0);
      first.collected = true;
      first.discovered = true;
      state.collectedShards = 1;
      var second = state.maze.shards[1];
      walkTo(second.x, second.y, 4);
      state.elapsed = 74.6;
      state.steps = 96;
      state.bannerTimer = 0;
    } else if (name === "gate") {
      loadLevel(1, false);
      state.maze.shards.forEach(function (sh) {
        walkTo(sh.x, sh.y, 0);
        sh.collected = true;
        sh.discovered = true;
      });
      state.collectedShards = state.maze.shards.length;
      state.gateOpen = true;
      state.maze.explored[state.maze.exit.y][state.maze.exit.x] = true;
      walkTo(state.maze.exit.x, state.maze.exit.y, 3);
      state.elapsed = 168.2;
      state.steps = 214;
      state.bannerTimer = 0;
    } else if (name === "win") {
      loadLevel(4, true);
      state.maze.shards.forEach(function (sh) {
        walkTo(sh.x, sh.y, 0);
        sh.collected = true;
        sh.discovered = true;
      });
      state.collectedShards = state.maze.shards.length;
      state.gateOpen = true;
      walkTo(state.maze.exit.x, state.maze.exit.y, 0);
      state.elapsed = 342.8;
      state.steps = 486;
      state.campaign.totalTime = 1186.4;
      state.campaign.totalSteps = 1492;
      state.campaign.totalShards = 26;
      state.campaign.totalExploration = 371;
      state.mode = "VICTORY";
      state.bannerTimer = 0;
    }
  }

  // Initialize Level 1 behind cover screen
  loadLevel(0, true);
  var shotName = new URLSearchParams(global.location.search).get("shot");
  if (shotName) stageShot(shotName);

  var lastFrame = performance.now();
  function loop(now) {
    var dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000));
    lastFrame = now;

    update(dt);
    renderer.render(state, dt);

    global.requestAnimationFrame(loop);
  }

  global.requestAnimationFrame(loop);
})(window);
