(function (global) {
  "use strict";

  var Lanterndeep = (global.Lanterndeep = global.Lanterndeep || {});

  var WIDTH = 1280;
  var HEIGHT = 800;

  var LAYOUT = {
    width: WIDTH,
    height: HEIGHT,
    topBar: { x: 16, y: 12, w: 900, h: 64 },
    viewport: { x: 16, y: 86, w: 900, h: 702 },
    sidebar: { x: 928, y: 12, w: 336, h: 776 },
    minimap: { x: 948, y: 112, w: 296, h: 274 },
    objectiveCard: { x: 948, y: 400, w: 296, h: 158 },
    controlsCard: { x: 948, y: 570, w: 296, h: 202 },
    buttons: {
      pulse: { x: 960, y: 718, w: 124, h: 40 },
      restart: { x: 1094, y: 718, w: 66, h: 40 },
      mute: { x: 1168, y: 718, w: 64, h: 40 },
      startAction: { x: 470, y: 582, w: 340, h: 56 },
      modalPrimary: { x: 470, y: 570, w: 340, h: 54 },
      modalSecondary: { x: 520, y: 638, w: 240, h: 38 }
    }
  };

  function roundRectPath(ctx, x, y, w, h, r) {
    var rad = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  function formatTime(seconds) {
    var total = Math.max(0, Math.floor(seconds));
    var mins = Math.floor(total / 60);
    var secs = total % 60;
    return (mins < 10 ? "0" : "") + mins + ":" + (secs < 10 ? "0" : "") + secs;
  }

  function createParchmentTexture(w, h) {
    var off = document.createElement("canvas");
    off.width = w;
    off.height = h;
    var octx = off.getContext("2d");

    // Base warm aged parchment gradient
    var baseGrad = octx.createLinearGradient(0, 0, w, h);
    baseGrad.addColorStop(0, "#efe3cb");
    baseGrad.addColorStop(0.45, "#e6d5b4");
    baseGrad.addColorStop(1, "#d8c199");
    octx.fillStyle = baseGrad;
    octx.fillRect(0, 0, w, h);

    // Organic sepia wash patches
    var rng = Lanterndeep.createRNG(88421);
    for (var i = 0; i < 28; i++) {
      var px = rng.range(0, w);
      var py = rng.range(0, h);
      var pr = rng.range(45, 160);
      var stain = octx.createRadialGradient(px, py, 2, px, py, pr);
      stain.addColorStop(0, "rgba(138, 98, 52, 0.065)");
      stain.addColorStop(1, "rgba(138, 98, 52, 0)");
      octx.fillStyle = stain;
      octx.fillRect(px - pr, py - pr, pr * 2, pr * 2);
    }

    // Subtle paper fiber speckles
    for (var s = 0; s < 1400; s++) {
      var sx = rng.range(0, w);
      var sy = rng.range(0, h);
      var alpha = rng.range(0.025, 0.07);
      octx.fillStyle = rng.chance(0.5)
        ? "rgba(88, 62, 34, " + alpha.toFixed(3) + ")"
        : "rgba(255, 250, 236, " + alpha.toFixed(3) + ")";
      octx.fillRect(sx, sy, rng.range(1, 2.5), rng.range(1, 2));
    }

    // Aged vignette around perimeter
    var vig = octx.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.34, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
    vig.addColorStop(0, "rgba(90, 58, 28, 0)");
    vig.addColorStop(1, "rgba(74, 46, 20, 0.28)");
    octx.fillStyle = vig;
    octx.fillRect(0, 0, w, h);

    return off;
  }

  function computeTileSize(maze) {
    if (maze.cols <= 13) return 56;
    if (maze.cols <= 17) return 48;
    if (maze.cols <= 21) return 42;
    if (maze.cols <= 25) return 42;
    return 40;
  }

  function createRenderer(canvas) {
    var ctx = canvas.getContext("2d");
    var dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = WIDTH * dpr;
    canvas.height = HEIGHT * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    var sidebarParchment = createParchmentTexture(LAYOUT.sidebar.w, LAYOUT.sidebar.h);
    var modalParchment = createParchmentTexture(660, 500);

    var camera = { x: 0, y: 0, initialized: false };

    function resetCamera() {
      camera.initialized = false;
    }

    function getViewportMetrics(maze) {
      var vp = LAYOUT.viewport;
      var tile = computeTileSize(maze);
      var worldW = maze.cols * tile;
      var worldH = maze.rows * tile;
      return {
        vp: vp,
        tile: tile,
        worldW: worldW,
        worldH: worldH
      };
    }

    function updateCamera(maze, playerPos, dt) {
      var m = getViewportMetrics(maze);
      var vp = m.vp;
      var targetX;
      var targetY;

      if (m.worldW <= vp.w - 24) {
        targetX = (m.worldW - vp.w) * 0.5;
      } else {
        targetX = (playerPos.x + 0.5) * m.tile - vp.w * 0.5;
        targetX = Math.max(-20, Math.min(m.worldW - vp.w + 20, targetX));
      }

      if (m.worldH <= vp.h - 24) {
        targetY = (m.worldH - vp.h) * 0.5;
      } else {
        targetY = (playerPos.y + 0.5) * m.tile - vp.h * 0.5;
        targetY = Math.max(-20, Math.min(m.worldH - vp.h + 20, targetY));
      }

      if (!camera.initialized) {
        camera.x = targetX;
        camera.y = targetY;
        camera.initialized = true;
      } else {
        var factor = 1 - Math.exp(-8.5 * dt);
        camera.x += (targetX - camera.x) * factor;
        camera.y += (targetY - camera.y) * factor;
      }

      return m;
    }

    function screenToTile(maze, mx, my) {
      var vp = LAYOUT.viewport;
      if (mx >= vp.x && mx <= vp.x + vp.w && my >= vp.y && my <= vp.y + vp.h) {
        var tile = computeTileSize(maze);
        var wx = mx - vp.x + camera.x;
        var wy = my - vp.y + camera.y;
        var tx = Math.floor(wx / tile);
        var ty = Math.floor(wy / tile);
        if (tx >= 0 && ty >= 0 && tx < maze.cols && ty < maze.rows) {
          return { x: tx, y: ty, source: "viewport" };
        }
      }

      var mm = LAYOUT.minimap;
      if (mx >= mm.x && mx <= mm.x + mm.w && my >= mm.y && my <= mm.y + mm.h) {
        var pad = 16;
        var innerW = mm.w - pad * 2;
        var innerH = mm.h - pad * 2;
        var cell = Math.min(innerW / maze.cols, innerH / maze.rows);
        var ox = mm.x + (mm.w - cell * maze.cols) * 0.5;
        var oy = mm.y + (mm.h - cell * maze.rows) * 0.5;
        var mtx = Math.floor((mx - ox) / cell);
        var mty = Math.floor((my - oy) / cell);
        if (mtx >= 0 && mty >= 0 && mtx < maze.cols && mty < maze.rows) {
          return { x: mtx, y: mty, source: "minimap" };
        }
      }

      return null;
    }

    function drawEmberIcon(cx, cy, radius, lit) {
      ctx.save();
      ctx.translate(cx, cy);
      if (lit) {
        var glow = ctx.createRadialGradient(0, 0, 1, 0, 0, radius * 2.1);
        glow.addColorStop(0, "rgba(255, 196, 86, 0.72)");
        glow.addColorStop(0.6, "rgba(255, 118, 38, 0.25)");
        glow.addColorStop(1, "rgba(255, 118, 38, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, radius * 2.1, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.beginPath();
      ctx.moveTo(0, -radius * 1.15);
      ctx.lineTo(radius * 0.8, 0);
      ctx.lineTo(0, radius * 1.15);
      ctx.lineTo(-radius * 0.8, 0);
      ctx.closePath();

      if (lit) {
        var g = ctx.createLinearGradient(0, -radius, 0, radius);
        g.addColorStop(0, "#fff2bd");
        g.addColorStop(0.45, "#ffb443");
        g.addColorStop(1, "#e8631f");
        ctx.fillStyle = g;
        ctx.fill();
        ctx.strokeStyle = "#fff4d0";
        ctx.lineWidth = 1.2;
        ctx.stroke();
      } else {
        ctx.fillStyle = "rgba(74, 58, 40, 0.16)";
        ctx.fill();
        ctx.strokeStyle = "rgba(84, 62, 40, 0.45)";
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
      ctx.restore();
    }

    function drawCompassRose(cx, cy, radius, inkColor) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.strokeStyle = inkColor;
      ctx.fillStyle = inkColor;
      ctx.lineWidth = 1;

      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.75, 0, Math.PI * 2);
      ctx.stroke();

      for (var i = 0; i < 4; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI) / 2);
        ctx.beginPath();
        ctx.moveTo(0, -radius);
        ctx.lineTo(radius * 0.18, -radius * 0.18);
        ctx.lineTo(0, 0);
        ctx.closePath();
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(0, -radius);
        ctx.lineTo(-radius * 0.18, -radius * 0.18);
        ctx.lineTo(0, 0);
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }

    function drawBackgroundFrame() {
      var bg = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
      bg.addColorStop(0, "#07141c");
      bg.addColorStop(0.55, "#051017");
      bg.addColorStop(1, "#040b10");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);

      // Subtle abyssal teal atmospheric glow behind maze
      var ambient = ctx.createRadialGradient(460, 420, 40, 460, 420, 560);
      ambient.addColorStop(0, "rgba(24, 92, 108, 0.16)");
      ambient.addColorStop(1, "rgba(6, 17, 24, 0)");
      ctx.fillStyle = ambient;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }

    function drawTopHud(state) {
      var bar = LAYOUT.topBar;
      var maze = state.maze;

      roundRectPath(ctx, bar.x, bar.y, bar.w, bar.h, 8);
      var grad = ctx.createLinearGradient(bar.x, bar.y, bar.x, bar.y + bar.h);
      grad.addColorStop(0, "#102734");
      grad.addColorStop(1, "#091822");
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = "rgba(212, 178, 118, 0.45)";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      var collected = state.collectedShards;
      var totalShards = maze.shards.length;
      var exploredPct = Lanterndeep.Maze.getExplorationPercent(maze);

      var cells = [
        { label: "DEPTH", value: maze.level.id + " / " + Lanterndeep.LEVELS.length, width: 112, accent: "#e8d7b7" },
        { label: "TIME", value: formatTime(state.elapsed), width: 136, accent: "#f3e6cc" },
        { label: "STEPS", value: String(state.steps), width: 116, accent: "#f3e6cc" },
        {
          label: "EMBER SHARDS",
          value: collected + " / " + totalShards,
          width: 158,
          accent: collected >= totalShards ? "#52f4dc" : "#ffbe55",
          icon: "ember"
        },
        { label: "CHARTED", value: exploredPct + "%", width: 138, accent: "#88d9cf" },
        {
          label: "REVEAL PULSE",
          value: state.pulsesLeft + " / " + maze.level.pulses,
          width: 184,
          accent: state.pulsesLeft > 0 ? "#52f4dc" : "#7b8d94",
          pips: { left: state.pulsesLeft, max: maze.level.pulses }
        }
      ];

      var curX = bar.x + 10;
      var gap = 7;

      for (var i = 0; i < cells.length; i++) {
        var cell = cells[i];
        var cy = bar.y + 7;
        var ch = bar.h - 14;

        roundRectPath(ctx, curX, cy, cell.width, ch, 6);
        ctx.fillStyle = "rgba(4, 13, 19, 0.62)";
        ctx.fill();
        ctx.strokeStyle = "rgba(198, 168, 114, 0.22)";
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.font = "600 10px 'Trebuchet MS', 'Segoe UI', sans-serif";
        ctx.fillStyle = "#a59c87";
        ctx.fillText(cell.label, curX + 11, cy + 7);

        ctx.textBaseline = "alphabetic";
        ctx.font = "700 19px Georgia, serif";
        ctx.fillStyle = cell.accent;

        if (cell.icon === "ember") {
          drawEmberIcon(curX + 20, cy + 34, 7, collected > 0);
          ctx.fillText(cell.value, curX + 35, cy + 41);
        } else if (cell.pips) {
          ctx.fillText(cell.value, curX + 11, cy + 41);
          var pipStart = curX + 80;
          for (var p = 0; p < cell.pips.max; p++) {
            var px = pipStart + p * 21;
            var py = cy + 34;
            ctx.beginPath();
            ctx.arc(px, py, 5.5, 0, Math.PI * 2);
            if (p < cell.pips.left) {
              ctx.fillStyle = "#48f2d8";
              ctx.fill();
              ctx.strokeStyle = "#d9fff8";
              ctx.lineWidth = 1.2;
              ctx.stroke();
            } else {
              ctx.fillStyle = "rgba(120, 146, 156, 0.22)";
              ctx.fill();
              ctx.strokeStyle = "rgba(120, 146, 156, 0.45)";
              ctx.lineWidth = 1;
              ctx.stroke();
            }
          }
        } else {
          ctx.fillText(cell.value, curX + 11, cy + 41);
        }

        curX += cell.width + gap;
      }
    }

    function drawWallTile(x, y, size, decor, lightFactor, hasFloorSouth, hasFloorNorth, time) {
      // Base sunken stone masonry
      var shade = decor.tone * 7;
      var r = Math.round(25 + shade + lightFactor * 26);
      var g = Math.round(52 + shade + lightFactor * 26);
      var b = Math.round(64 + shade + lightFactor * 16);

      ctx.fillStyle = "rgb(" + r + "," + g + "," + b + ")";
      ctx.fillRect(x, y, size + 0.6, size + 0.6);

      // Stone top cap bevel
      var capH = Math.max(4, size * 0.16);
      ctx.fillStyle = "rgba(155, 206, 214, " + (0.08 + lightFactor * 0.12).toFixed(3) + ")";
      ctx.fillRect(x, y, size, capH);

      // Masonry mortar lines
      ctx.strokeStyle = "rgba(4, 14, 20, " + (0.42 + lightFactor * 0.18).toFixed(3) + ")";
      ctx.lineWidth = 1;
      var midY = y + size * 0.5;
      ctx.beginPath();
      ctx.moveTo(x, midY);
      ctx.lineTo(x + size, midY);
      var v1 = x + size * decor.brickOffset;
      ctx.moveTo(v1, y);
      ctx.lineTo(v1, midY);
      var v2 = x + size * ((decor.brickOffset + 0.5) % 1);
      ctx.moveTo(v2, midY);
      ctx.lineTo(v2, y + size);
      ctx.stroke();

      // Southern stone ledge face when overlooking a corridor
      if (hasFloorSouth) {
        var faceH = Math.max(6, size * 0.22);
        var fg = ctx.createLinearGradient(x, y + size - faceH, x, y + size);
        fg.addColorStop(0, "rgba(9, 25, 34, 0.35)");
        fg.addColorStop(1, "rgba(4, 12, 18, 0.85)");
        ctx.fillStyle = fg;
        ctx.fillRect(x, y + size - faceH, size, faceH);
      }

      if (hasFloorNorth) {
        ctx.fillStyle = "rgba(218, 198, 152, " + (0.06 + lightFactor * 0.12).toFixed(3) + ")";
        ctx.fillRect(x, y, size, 2);
      }

      // Sea-moss patina
      if (decor.moss > 0) {
        var mx = decor.mossCorner % 2 === 0 ? x + size * 0.22 : x + size * 0.78;
        var my = decor.mossCorner < 2 ? y + size * 0.24 : y + size * 0.74;
        var mr = size * (0.14 + decor.moss * 0.12);
        ctx.fillStyle = "rgba(46, 134, 118, " + (0.16 + lightFactor * 0.24).toFixed(3) + ")";
        ctx.beginPath();
        ctx.arc(mx, my, mr, 0, Math.PI * 2);
        ctx.fill();
      }

      // Faint carved nautical wall rune
      if (decor.rune && lightFactor > 0.15) {
        var glowA = (0.12 + 0.08 * Math.sin(time * 2.2 + x)) * lightFactor;
        ctx.strokeStyle = "rgba(86, 224, 204, " + glowA.toFixed(3) + ")";
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(x + size * 0.5, y + size * 0.5, size * 0.16, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    function drawFloorTile(x, y, size, decor, lightFactor, hasWallNorth, time) {
      // Damp sunken flagstone with subtle warm shift under lantern
      var shade = decor.tone * 6;
      var r = Math.round(13 + shade + lightFactor * 36);
      var g = Math.round(32 + shade + lightFactor * 34);
      var b = Math.round(42 + shade + lightFactor * 18);

      ctx.fillStyle = "rgb(" + r + "," + g + "," + b + ")";
      ctx.fillRect(x, y, size + 0.5, size + 0.5);

      // Subtle stone tile outline
      ctx.strokeStyle = "rgba(5, 16, 24, 0.45)";
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, size - 1, size - 1);

      // Soft inner flagstone bevel
      ctx.strokeStyle = "rgba(182, 212, 216, " + (0.035 + lightFactor * 0.065).toFixed(3) + ")";
      ctx.strokeRect(x + 3, y + 3, size - 6, size - 6);

      // Shadow cast from northern wall
      if (hasWallNorth) {
        var sh = ctx.createLinearGradient(x, y, x, y + size * 0.34);
        sh.addColorStop(0, "rgba(2, 9, 14, 0.58)");
        sh.addColorStop(1, "rgba(2, 9, 14, 0)");
        ctx.fillStyle = sh;
        ctx.fillRect(x, y, size, size * 0.34);
      }

      // Shallow water puddle with shimmering caustics
      if (decor.puddle) {
        var shimmer = 0.5 + 0.5 * Math.sin(time * 2.1 + decor.puddlePhase);
        ctx.fillStyle = "rgba(44, 152, 164, " + (0.08 + lightFactor * 0.11).toFixed(3) + ")";
        ctx.beginPath();
        ctx.ellipse(x + size * 0.52, y + size * 0.56, size * 0.28, size * 0.17, 0.25, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = "rgba(128, 244, 232, " + ((0.06 + shimmer * 0.12) * (0.4 + lightFactor)).toFixed(3) + ")";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(x + size * 0.48, y + size * 0.54, size * (0.09 + shimmer * 0.06), 0, Math.PI * 1.3);
        ctx.stroke();
      }
    }

    function drawExitGate(wx, wy, size, unlocked, time) {
      var cx = wx + size * 0.5;
      var cy = wy + size * 0.5;
      var pulse = 0.5 + 0.5 * Math.sin(time * (unlocked ? 4.2 : 2.0));

      ctx.save();

      // Radiant cyan floor halo
      var haloR = size * (unlocked ? 1.45 + pulse * 0.22 : 0.95 + pulse * 0.1);
      var halo = ctx.createRadialGradient(cx, cy, size * 0.1, cx, cy, haloR);
      if (unlocked) {
        halo.addColorStop(0, "rgba(96, 255, 238, 0.78)");
        halo.addColorStop(0.45, "rgba(38, 224, 204, 0.34)");
        halo.addColorStop(1, "rgba(38, 224, 204, 0)");
      } else {
        halo.addColorStop(0, "rgba(68, 198, 192, 0.36)");
        halo.addColorStop(0.55, "rgba(36, 134, 138, 0.14)");
        halo.addColorStop(1, "rgba(36, 134, 138, 0)");
      }
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, haloR, 0, Math.PI * 2);
      ctx.fill();

      // Stone plinth & archway
      var archW = size * 0.72;
      var archH = size * 0.76;
      var ax = cx - archW * 0.5;
      var ay = cy - archH * 0.5;

      // Portal interior
      ctx.beginPath();
      ctx.arc(cx, ay + archW * 0.42, archW * 0.36, Math.PI, 0, false);
      ctx.lineTo(cx + archW * 0.36, ay + archH - 3);
      ctx.lineTo(cx - archW * 0.36, ay + archH - 3);
      ctx.closePath();

      if (unlocked) {
        var portalGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, archW * 0.55);
        portalGrad.addColorStop(0, "#e6fffb");
        portalGrad.addColorStop(0.45, "#42f5dc");
        portalGrad.addColorStop(1, "#0d747a");
        ctx.fillStyle = portalGrad;
        ctx.fill();

        // Swirling vortex rings
        ctx.strokeStyle = "rgba(230, 255, 252, 0.75)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(cx, cy + 2, size * (0.16 + 0.05 * pulse), time * 2.5, time * 2.5 + Math.PI * 1.45);
        ctx.stroke();
      } else {
        ctx.fillStyle = "#0a2029";
        ctx.fill();

        // Sealed rune bars
        ctx.strokeStyle = "rgba(88, 214, 206, " + (0.45 + pulse * 0.3).toFixed(3) + ")";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(cx - archW * 0.24, cy - archH * 0.1);
        ctx.lineTo(cx + archW * 0.24, cy + archH * 0.24);
        ctx.moveTo(cx + archW * 0.24, cy - archH * 0.1);
        ctx.lineTo(cx - archW * 0.24, cy + archH * 0.24);
        ctx.stroke();
      }

      // Carved cyan-trimmed arch border
      ctx.strokeStyle = unlocked ? "#92fff0" : "#56bdb8";
      ctx.lineWidth = unlocked ? 3 : 2.2;
      ctx.beginPath();
      ctx.arc(cx, ay + archW * 0.42, archW * 0.4, Math.PI, 0, false);
      ctx.lineTo(cx + archW * 0.4, ay + archH - 2);
      ctx.moveTo(cx - archW * 0.4, ay + archW * 0.42);
      ctx.lineTo(cx - archW * 0.4, ay + archH - 2);
      ctx.stroke();

      // Glowing keystone diamond at top of arch
      ctx.fillStyle = unlocked ? "#ffffff" : "#6fe4d8";
      ctx.beginPath();
      ctx.moveTo(cx, ay - 3);
      ctx.lineTo(cx + 4.5, ay + 2);
      ctx.lineTo(cx, ay + 7);
      ctx.lineTo(cx - 4.5, ay + 2);
      ctx.closePath();
      ctx.fill();

      // Clear floating status tag above exit
      var tagText = unlocked ? "EXIT OPEN" : "SEALED GATE";
      ctx.font = "700 10px 'Trebuchet MS', 'Segoe UI', sans-serif";
      var tw = ctx.measureText(tagText).width + 12;
      var tx = cx - tw * 0.5;
      var ty = wy - 15 - (unlocked ? Math.sin(time * 4) * 2 : 0);

      roundRectPath(ctx, tx, ty, tw, 15, 4);
      ctx.fillStyle = unlocked ? "rgba(7, 46, 52, 0.92)" : "rgba(8, 22, 30, 0.85)";
      ctx.fill();
      ctx.strokeStyle = unlocked ? "#5efce4" : "rgba(92, 198, 192, 0.55)";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = unlocked ? "#cafff7" : "#92d8d2";
      ctx.fillText(tagText, cx, ty + 7.8);

      ctx.restore();
    }

    function drawEmberShardWorld(wx, wy, size, shard, time) {
      var bob = Math.sin(time * 3.4 + shard.phase) * (size * 0.065);
      var cx = wx + size * 0.5;
      var cy = wy + size * 0.5 + bob;
      var pulse = 0.5 + 0.5 * Math.sin(time * 5.2 + shard.phase);

      ctx.save();

      // Warm ember glow
      var rGlow = size * (0.72 + pulse * 0.16);
      var glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, rGlow);
      glow.addColorStop(0, "rgba(255, 224, 130, 0.85)");
      glow.addColorStop(0.42, "rgba(255, 138, 44, 0.36)");
      glow.addColorStop(1, "rgba(255, 110, 20, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, rGlow, 0, Math.PI * 2);
      ctx.fill();

      // Subtle ground reflection
      ctx.fillStyle = "rgba(255, 168, 66, 0.25)";
      ctx.beginPath();
      ctx.ellipse(wx + size * 0.5, wy + size * 0.78, size * 0.2, size * 0.08, 0, 0, Math.PI * 2);
      ctx.fill();

      // Crystal shard facets
      var r = size * 0.27;
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 1.25);
      ctx.lineTo(cx + r * 0.78, cy - r * 0.12);
      ctx.lineTo(cx + r * 0.45, cy + r * 1.05);
      ctx.lineTo(cx - r * 0.45, cy + r * 1.05);
      ctx.lineTo(cx - r * 0.78, cy - r * 0.12);
      ctx.closePath();

      var cg = ctx.createLinearGradient(cx, cy - r, cx, cy + r);
      cg.addColorStop(0, "#fff8d6");
      cg.addColorStop(0.38, "#ffbd4a");
      cg.addColorStop(1, "#e85d1a");
      ctx.fillStyle = cg;
      ctx.fill();

      ctx.strokeStyle = "#fff5d2";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Inner bright core
      ctx.fillStyle = "rgba(255, 255, 240, 0.85)";
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 0.65);
      ctx.lineTo(cx + r * 0.28, cy);
      ctx.lineTo(cx, cy + r * 0.45);
      ctx.lineTo(cx - r * 0.28, cy);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }

    function drawPlayer(wx, wy, size, player, time) {
      var cx = wx + size * 0.5;
      var cy = wy + size * 0.5;
      var walkBob = player.moving ? Math.sin(time * 18) * 1.8 : Math.sin(time * 2.8) * 0.7;
      var angle = Math.atan2(player.facingY, player.facingX);

      ctx.save();
      ctx.translate(cx, cy + walkBob);

      // Soft shadow beneath cloak
      ctx.fillStyle = "rgba(2, 8, 12, 0.55)";
      ctx.beginPath();
      ctx.ellipse(0, size * 0.22 - walkBob * 0.5, size * 0.29, size * 0.18, 0, 0, Math.PI * 2);
      ctx.fill();

      // Lantern held slightly forward
      var lx = Math.cos(angle) * size * 0.32;
      var ly = Math.sin(angle) * size * 0.32;
      var flicker = 0.92 + 0.08 * Math.sin(time * 17.3) + 0.05 * Math.cos(time * 29.1);

      // Warm lantern bloom
      var lGlow = ctx.createRadialGradient(lx, ly, 1, lx, ly, size * 1.15 * flicker);
      lGlow.addColorStop(0, "rgba(255, 244, 198, 0.92)");
      lGlow.addColorStop(0.28, "rgba(255, 184, 72, 0.46)");
      lGlow.addColorStop(0.65, "rgba(255, 132, 36, 0.14)");
      lGlow.addColorStop(1, "rgba(255, 132, 36, 0)");
      ctx.fillStyle = lGlow;
      ctx.beginPath();
      ctx.arc(lx, ly, size * 1.15 * flicker, 0, Math.PI * 2);
      ctx.fill();

      // Cloak & shoulders
      ctx.fillStyle = "#163547";
      ctx.strokeStyle = "#d9b77c";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Hood fold
      ctx.fillStyle = "#214b61";
      ctx.beginPath();
      ctx.arc(-Math.cos(angle) * size * 0.05, -Math.sin(angle) * size * 0.05, size * 0.18, 0, Math.PI * 2);
      ctx.fill();

      // Brass lantern casing
      ctx.fillStyle = "#e8be6c";
      ctx.strokeStyle = "#694518";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(lx, ly, size * 0.125, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Bright flame heart
      ctx.fillStyle = "#fffbe4";
      ctx.beginPath();
      ctx.arc(lx, ly, size * 0.068 * flicker, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    function drawMazeViewport(state, metrics) {
      var vp = metrics.vp;
      var tile = metrics.tile;
      var maze = state.maze;
      var time = state.time;

      ctx.save();
      roundRectPath(ctx, vp.x, vp.y, vp.w, vp.h, 8);
      ctx.clip();

      // Deep ocean chart background inside viewport
      var vpBg = ctx.createRadialGradient(
        vp.x + vp.w * 0.5,
        vp.y + vp.h * 0.5,
        30,
        vp.x + vp.w * 0.5,
        vp.y + vp.h * 0.5,
        vp.w * 0.7
      );
      vpBg.addColorStop(0, "#091b25");
      vpBg.addColorStop(1, "#040d13");
      ctx.fillStyle = vpBg;
      ctx.fillRect(vp.x, vp.y, vp.w, vp.h);

      // Subtle abyssal sea-chart grid lines behind fog
      ctx.strokeStyle = "rgba(62, 134, 148, 0.075)";
      ctx.lineWidth = 1;
      var offsetX = -(camera.x % tile);
      var offsetY = -(camera.y % tile);
      ctx.beginPath();
      for (var gx = vp.x + offsetX; gx <= vp.x + vp.w; gx += tile) {
        ctx.moveTo(gx, vp.y);
        ctx.lineTo(gx, vp.y + vp.h);
      }
      for (var gy = vp.y + offsetY; gy <= vp.y + vp.h; gy += tile) {
        ctx.moveTo(vp.x, gy);
        ctx.lineTo(vp.x + vp.w, gy);
      }
      ctx.stroke();

      // Visible tile range
      var startCol = Math.max(0, Math.floor(camera.x / tile) - 1);
      var endCol = Math.min(maze.cols - 1, Math.ceil((camera.x + vp.w) / tile) + 1);
      var startRow = Math.max(0, Math.floor(camera.y / tile) - 1);
      var endRow = Math.min(maze.rows - 1, Math.ceil((camera.y + vp.h) / tile) + 1);

      var y, x, wx, wy;

      // Render tiles
      for (y = startRow; y <= endRow; y++) {
        for (x = startCol; x <= endCol; x++) {
          wx = vp.x + x * tile - camera.x;
          wy = vp.y + y * tile - camera.y;

          var isExit = x === maze.exit.x && y === maze.exit.y;
          var explored = maze.explored[y][x];
          var curLight = maze.light[y][x];
          var pGlow = maze.pulseGlow[y][x];

          // Always give exit cell subtle discoverable beacon once unlocked or explored
          var effectiveLight = Math.max(curLight, pGlow * 0.9);
          if (!explored && pGlow <= 0.02 && !(isExit && state.gateOpen)) {
            continue;
          }

          var renderBrightness = Math.max(explored ? 0.24 : 0.0, effectiveLight);
          if (isExit && state.gateOpen) {
            renderBrightness = Math.max(renderBrightness, 0.55);
          }

          if (maze.grid[y][x] === 1) {
            var hasFloorSouth = y + 1 < maze.rows && maze.grid[y + 1][x] === 0;
            var hasFloorNorth = y - 1 >= 0 && maze.grid[y - 1][x] === 0;
            drawWallTile(wx, wy, tile, maze.decor[y][x], renderBrightness, hasFloorSouth, hasFloorNorth, time);
          } else {
            var hasWallNorth = y - 1 >= 0 && maze.grid[y - 1][x] === 1;
            drawFloorTile(wx, wy, tile, maze.decor[y][x], renderBrightness, hasWallNorth, time);
          }

          // Fog dimming for explored but currently unlit areas
          if (effectiveLight < 0.95) {
            var fogAlpha = (1 - effectiveLight) * (explored ? 0.52 : 0.72);
            if (isExit && state.gateOpen) fogAlpha *= 0.35;
            if (fogAlpha > 0.01) {
              ctx.fillStyle = "rgba(4, 15, 22, " + fogAlpha.toFixed(3) + ")";
              ctx.fillRect(wx, wy, tile + 0.6, tile + 0.6);
            }
          }

          // Bioluminescent sonar tint during Reveal Pulse
          if (pGlow > 0.04) {
            ctx.fillStyle = "rgba(56, 240, 214, " + (pGlow * 0.22).toFixed(3) + ")";
            ctx.fillRect(wx, wy, tile + 0.5, tile + 0.5);
          }
        }
      }

      // Draw water ripples left by footsteps
      for (var r = 0; r < state.ripples.length; r++) {
        var rip = state.ripples[r];
        var rx = vp.x + (rip.x + 0.5) * tile - camera.x;
        var ry = vp.y + (rip.y + 0.5) * tile - camera.y;
        ctx.strokeStyle = "rgba(128, 228, 224, " + (rip.alpha * 0.45).toFixed(3) + ")";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(rx, ry, rip.radius * tile, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Draw click-to-move golden parchment path trail
      if (state.path.length > 0) {
        ctx.save();
        ctx.strokeStyle = "rgba(255, 206, 110, 0.72)";
        ctx.lineWidth = 2.6;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.moveTo(
          vp.x + (state.player.renderX + 0.5) * tile - camera.x,
          vp.y + (state.player.renderY + 0.5) * tile - camera.y
        );
        for (var p = 0; p < state.path.length; p++) {
          ctx.lineTo(
            vp.x + (state.path[p].x + 0.5) * tile - camera.x,
            vp.y + (state.path[p].y + 0.5) * tile - camera.y
          );
        }
        ctx.stroke();
        ctx.setLineDash([]);

        var lastNode = state.path[state.path.length - 1];
        var gx2 = vp.x + (lastNode.x + 0.5) * tile - camera.x;
        var gy2 = vp.y + (lastNode.y + 0.5) * tile - camera.y;
        ctx.strokeStyle = "rgba(255, 220, 138, 0.9)";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(gx2, gy2, tile * (0.22 + 0.04 * Math.sin(time * 6)), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Draw Exit Gate (visible when explored, pulsed, or unlocked)
      var ex = maze.exit.x;
      var ey = maze.exit.y;
      if (maze.explored[ey][ex] || maze.pulseGlow[ey][ex] > 0.05 || state.gateOpen) {
        drawExitGate(
          vp.x + ex * tile - camera.x,
          vp.y + ey * tile - camera.y,
          tile,
          state.gateOpen,
          time
        );
      }

      // Draw Ember Shards in dead ends
      for (var s = 0; s < maze.shards.length; s++) {
        var sh = maze.shards[s];
        if (sh.collected) continue;
        if (!maze.explored[sh.y][sh.x] && maze.pulseGlow[sh.y][sh.x] <= 0.05) continue;
        drawEmberShardWorld(
          vp.x + sh.x * tile - camera.x,
          vp.y + sh.y * tile - camera.y,
          tile,
          sh,
          time
        );
      }

      // Draw Lantern Night-Walker
      drawPlayer(
        vp.x + state.player.renderX * tile - camera.x,
        vp.y + state.player.renderY * tile - camera.y,
        tile,
        state.player,
        time
      );

      // Soft warm radial lantern atmosphere overlay centered on player
      var pScreenX = vp.x + (state.player.renderX + 0.5) * tile - camera.x;
      var pScreenY = vp.y + (state.player.renderY + 0.5) * tile - camera.y;
      var lanternFlicker = 0.95 + 0.05 * Math.sin(time * 13.7);
      var lanternR = tile * 4.1 * lanternFlicker;

      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      var warmHalo = ctx.createRadialGradient(pScreenX, pScreenY, tile * 0.15, pScreenX, pScreenY, lanternR);
      warmHalo.addColorStop(0, "rgba(255, 200, 102, 0.24)");
      warmHalo.addColorStop(0.42, "rgba(245, 148, 52, 0.11)");
      warmHalo.addColorStop(1, "rgba(245, 148, 52, 0)");
      ctx.fillStyle = warmHalo;
      ctx.beginPath();
      ctx.arc(pScreenX, pScreenY, lanternR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Active Reveal Pulse expanding shockwaves
      for (var w = 0; w < state.pulseWaves.length; w++) {
        var wave = state.pulseWaves[w];
        var wScreenX = vp.x + (wave.x + 0.5) * tile - camera.x;
        var wScreenY = vp.y + (wave.y + 0.5) * tile - camera.y;
        var wRadius = wave.radius * tile;
        var alpha = Math.max(0, 1 - wave.radius / wave.maxRadius);

        ctx.save();
        ctx.strokeStyle = "rgba(84, 248, 224, " + (alpha * 0.9).toFixed(3) + ")";
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(wScreenX, wScreenY, wRadius, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = "rgba(255, 214, 130, " + (alpha * 0.55).toFixed(3) + ")";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(wScreenX, wScreenY, Math.max(2, wRadius - 8), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Floating spark / ember / portal particles
      for (var pt = 0; pt < state.particles.length; pt++) {
        var part = state.particles[pt];
        var px2 = vp.x + part.x * tile - camera.x;
        var py2 = vp.y + part.y * tile - camera.y;
        ctx.fillStyle = part.color.replace("ALPHA", Math.max(0, part.life / part.maxLife).toFixed(3));
        ctx.beginPath();
        ctx.arc(px2, py2, part.size, 0, Math.PI * 2);
        ctx.fill();
      }

      // Off-screen Exit Beacon Arrow when gate is unlocked on larger depths
      if (state.gateOpen) {
        var exitSX = vp.x + (ex + 0.5) * tile - camera.x;
        var exitSY = vp.y + (ey + 0.5) * tile - camera.y;
        var margin = 28;
        var offscreen =
          exitSX < vp.x + margin ||
          exitSX > vp.x + vp.w - margin ||
          exitSY < vp.y + margin ||
          exitSY > vp.y + vp.h - margin;

        if (offscreen) {
          var vcx = vp.x + vp.w * 0.5;
          var vcy = vp.y + vp.h * 0.5;
          var ang = Math.atan2(exitSY - vcy, exitSX - vcx);
          var edgeX = Math.max(vp.x + 34, Math.min(vp.x + vp.w - 34, exitSX));
          var edgeY = Math.max(vp.y + 34, Math.min(vp.y + vp.h - 34, exitSY));

          ctx.save();
          ctx.translate(edgeX, edgeY);
          ctx.rotate(ang);
          ctx.fillStyle = "#52f7df";
          ctx.strokeStyle = "#062e34";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(14, 0);
          ctx.lineTo(-10, -9);
          ctx.lineTo(-5, 0);
          ctx.lineTo(-10, 9);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }

      // Subtle inner vignette around viewport edges
      var edgeVig = ctx.createRadialGradient(
        vp.x + vp.w * 0.5,
        vp.y + vp.h * 0.5,
        vp.h * 0.36,
        vp.x + vp.w * 0.5,
        vp.y + vp.h * 0.5,
        vp.w * 0.66
      );
      edgeVig.addColorStop(0, "rgba(0, 0, 0, 0)");
      edgeVig.addColorStop(1, "rgba(2, 9, 14, 0.52)");
      ctx.fillStyle = edgeVig;
      ctx.fillRect(vp.x, vp.y, vp.w, vp.h);

      // Door-Open Banner overlay inside top of viewport
      if (state.bannerTimer > 0 && state.bannerText) {
        drawBanner(vp, state.bannerText, state.bannerSubtext, state.bannerTimer, state.bannerDuration);
      }

      ctx.restore();

      // Viewport brass frame border & corner brackets
      roundRectPath(ctx, vp.x, vp.y, vp.w, vp.h, 8);
      ctx.strokeStyle = "rgba(210, 176, 114, 0.5)";
      ctx.lineWidth = 1.8;
      ctx.stroke();

      drawBrassCorners(vp.x, vp.y, vp.w, vp.h, 14);
    }

    function drawBrassCorners(x, y, w, h, len) {
      ctx.save();
      ctx.strokeStyle = "#d9b574";
      ctx.lineWidth = 2.4;

      var corners = [
        [x + 2, y + len, x + 2, y + 2, x + len, y + 2],
        [x + w - len, y + 2, x + w - 2, y + 2, x + w - 2, y + len],
        [x + 2, y + h - len, x + 2, y + h - 2, x + len, y + h - 2],
        [x + w - len, y + h - 2, x + w - 2, y + h - 2, x + w - 2, y + h - len]
      ];
      for (var i = 0; i < corners.length; i++) {
        var c = corners[i];
        ctx.beginPath();
        ctx.moveTo(c[0], c[1]);
        ctx.lineTo(c[2], c[3]);
        ctx.lineTo(c[4], c[5]);
        ctx.stroke();
      }
      ctx.restore();
    }

    function drawBanner(vp, title, subtitle, timer, duration) {
      var progress = 1 - timer / duration;
      var alpha = 1;
      if (progress < 0.14) alpha = progress / 0.14;
      else if (progress > 0.8) alpha = (1 - progress) / 0.2;
      alpha = Math.max(0, Math.min(1, alpha));

      var bw = 540;
      var bh = 62;
      var bx = vp.x + (vp.w - bw) * 0.5;
      var slide = progress < 0.14 ? (1 - progress / 0.14) * -18 : 0;
      var by = vp.y + 20 + slide;

      ctx.save();
      ctx.globalAlpha = alpha;

      roundRectPath(ctx, bx, by, bw, bh, 8);
      var grad = ctx.createLinearGradient(bx, by, bx + bw, by);
      grad.addColorStop(0, "rgba(7, 30, 38, 0.94)");
      grad.addColorStop(0.5, "rgba(13, 56, 62, 0.96)");
      grad.addColorStop(1, "rgba(7, 30, 38, 0.94)");
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.strokeStyle = "#5ef9e0";
      ctx.lineWidth = 2;
      ctx.stroke();

      // Inner gold accent rule
      roundRectPath(ctx, bx + 4, by + 4, bw - 8, bh - 8, 5);
      ctx.strokeStyle = "rgba(226, 188, 120, 0.45)";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "700 18px Georgia, serif";
      ctx.fillStyle = "#c8fff6";
      ctx.fillText(title, bx + bw * 0.5, by + 23);

      ctx.font = "600 12px 'Trebuchet MS', 'Segoe UI', sans-serif";
      ctx.fillStyle = "#ebd7b0";
      ctx.fillText(subtitle, bx + bw * 0.5, by + 45);

      ctx.restore();
    }

    function drawParchmentMinimap(state) {
      var mm = LAYOUT.minimap;
      var maze = state.maze;
      var time = state.time;

      // Inset parchment chart frame
      roundRectPath(ctx, mm.x, mm.y, mm.w, mm.h, 6);
      ctx.fillStyle = "#efe4cd";
      ctx.fill();
      ctx.strokeStyle = "#5b442b";
      ctx.lineWidth = 2;
      ctx.stroke();

      // Double hairline nautical border
      roundRectPath(ctx, mm.x + 5, mm.y + 5, mm.w - 10, mm.h - 10, 4);
      ctx.strokeStyle = "rgba(92, 68, 42, 0.42)";
      ctx.lineWidth = 1;
      ctx.stroke();

      // Watermark compass rose in parchment background
      drawCompassRose(mm.x + mm.w - 34, mm.y + mm.h - 32, 16, "rgba(104, 78, 48, 0.28)");

      // Subtle parchment chart latitude lines
      ctx.strokeStyle = "rgba(116, 88, 54, 0.11)";
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      for (var ly = mm.y + 34; ly < mm.y + mm.h - 16; ly += 32) {
        ctx.moveTo(mm.x + 10, ly);
        ctx.lineTo(mm.x + mm.w - 10, ly);
      }
      for (var lx = mm.x + 36; lx < mm.x + mm.w - 16; lx += 36) {
        ctx.moveTo(lx, mm.y + 10);
        ctx.lineTo(lx, mm.y + mm.h - 10);
      }
      ctx.stroke();

      // Calculate cell layout inside minimap
      var pad = 16;
      var topOffset = 18;
      var availW = mm.w - pad * 2;
      var availH = mm.h - pad - topOffset - 12;
      var cell = Math.min(availW / maze.cols, availH / maze.rows);
      var ox = mm.x + (mm.w - cell * maze.cols) * 0.5;
      var oy = mm.y + topOffset + (availH - cell * maze.rows) * 0.5;

      // Minimap header strip
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.font = "700 10px 'Trebuchet MS', 'Segoe UI', sans-serif";
      ctx.fillStyle = "#5c442a";
      ctx.fillText("PARCHMENT CHART", mm.x + 13, mm.y + 15);

      ctx.textAlign = "right";
      ctx.fillStyle = "#2b6c6b";
      ctx.fillText("CLICK TO ROUTE", mm.x + mm.w - 13, mm.y + 15);

      // Draw explored maze tiles onto parchment
      for (var y = 0; y < maze.rows; y++) {
        for (var x = 0; x < maze.cols; x++) {
          if (!maze.explored[y][x]) continue;
          var cx = ox + x * cell;
          var cy = oy + y * cell;

          if (maze.grid[y][x] === 1) {
            ctx.fillStyle = "#3c2e20";
            ctx.fillRect(cx, cy, cell + 0.5, cell + 0.5);
          } else {
            ctx.fillStyle = maze.pulseGlow[y][x] > 0.1
              ? "rgba(44, 178, 166, 0.34)"
              : "rgba(182, 164, 130, 0.56)";
            ctx.fillRect(cx, cy, cell + 0.4, cell + 0.4);
          }
        }
      }

      // Draw auto-path preview on minimap
      if (state.path.length > 0) {
        ctx.strokeStyle = "#c46b14";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(
          ox + (state.player.renderX + 0.5) * cell,
          oy + (state.player.renderY + 0.5) * cell
        );
        for (var p = 0; p < state.path.length; p++) {
          ctx.lineTo(
            ox + (state.path[p].x + 0.5) * cell,
            oy + (state.path[p].y + 0.5) * cell
          );
        }
        ctx.stroke();
      }

      // Draw discovered Ember Shards on parchment chart
      for (var s = 0; s < maze.shards.length; s++) {
        var sh = maze.shards[s];
        if (!sh.discovered) continue;
        var sx = ox + (sh.x + 0.5) * cell;
        var sy = oy + (sh.y + 0.5) * cell;

        if (!sh.collected) {
          var sr = Math.max(3.2, cell * 0.42);
          ctx.fillStyle = "#e67c17";
          ctx.strokeStyle = "#fff1c2";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(sx, sy - sr);
          ctx.lineTo(sx + sr * 0.82, sy);
          ctx.lineTo(sx, sy + sr);
          ctx.lineTo(sx - sr * 0.82, sy);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else {
          // Collected shard marked with delicate ink cross
          ctx.strokeStyle = "rgba(116, 86, 52, 0.55)";
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(sx - 2.5, sy - 2.5);
          ctx.lineTo(sx + 2.5, sy + 2.5);
          ctx.moveTo(sx + 2.5, sy - 2.5);
          ctx.lineTo(sx - 2.5, sy + 2.5);
          ctx.stroke();
        }
      }

      // Exit Gate Marker — ALWAYS clearly marked on the parchment chart
      var ex = ox + (maze.exit.x + 0.5) * cell;
      var ey = oy + (maze.exit.y + 0.5) * cell;
      var pulse = 0.5 + 0.5 * Math.sin(time * (state.gateOpen ? 5.5 : 2.2));
      var exitR = Math.max(4.5, cell * 0.52);

      if (state.gateOpen) {
        ctx.strokeStyle = "rgba(16, 178, 166, " + (0.45 + pulse * 0.5).toFixed(3) + ")";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(ex, ey, exitR + 3 + pulse * 3.5, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = "#18d4be";
        ctx.strokeStyle = "#08484c";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(ex, ey, exitR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.strokeStyle = "#1b8e8c";
        ctx.lineWidth = 1.5;
        ctx.setLineDash([2.5, 2]);
        ctx.beginPath();
        ctx.arc(ex, ey, exitR + 2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = "#269e9c";
        ctx.beginPath();
        ctx.arc(ex, ey, exitR * 0.65, 0, Math.PI * 2);
        ctx.fill();
      }

      // Player lantern dot on parchment chart
      var px = ox + (state.player.renderX + 0.5) * cell;
      var py = oy + (state.player.renderY + 0.5) * cell;

      ctx.fillStyle = "rgba(245, 162, 42, 0.35)";
      ctx.beginPath();
      ctx.arc(px, py, Math.max(6.5, cell * 0.72), 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#ffb838";
      ctx.strokeStyle = "#4d2b0c";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(px, py, Math.max(3.6, cell * 0.38), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Legend strip at bottom of minimap
      var ly2 = mm.y + mm.h - 12;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.font = "600 9.5px 'Trebuchet MS', 'Segoe UI', sans-serif";

      ctx.fillStyle = "#d98c16";
      ctx.beginPath();
      ctx.arc(mm.x + 16, ly2, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#523d26";
      ctx.fillText("You", mm.x + 23, ly2);

      ctx.fillStyle = "#e67c17";
      ctx.fillRect(mm.x + 54, ly2 - 3, 6, 6);
      ctx.fillStyle = "#523d26";
      ctx.fillText("Shard", mm.x + 64, ly2);

      ctx.fillStyle = "#18b5a6";
      ctx.beginPath();
      ctx.arc(mm.x + 109, ly2, 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#523d26";
      ctx.fillText(state.gateOpen ? "Exit Open" : "Exit Seal", mm.x + 117, ly2);
    }

    function drawSidebarButton(rect, label, active, hovered, accentType) {
      ctx.save();
      roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 6);

      if (accentType === "pulse") {
        if (active) {
          var g = ctx.createLinearGradient(rect.x, rect.y, rect.x, rect.y + rect.h);
          g.addColorStop(0, hovered ? "#1c6a72" : "#14535c");
          g.addColorStop(1, "#0b363e");
          ctx.fillStyle = g;
        } else {
          ctx.fillStyle = "rgba(86, 76, 62, 0.25)";
        }
        ctx.fill();
        ctx.strokeStyle = active ? "#46ebd2" : "rgba(92, 74, 52, 0.35)";
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = active ? "#d8fff8" : "#7c6b56";
      } else {
        ctx.fillStyle = hovered ? "rgba(90, 66, 38, 0.22)" : "rgba(90, 66, 38, 0.12)";
        ctx.fill();
        ctx.strokeStyle = hovered ? "#4b351e" : "rgba(92, 68, 42, 0.48)";
        ctx.lineWidth = 1.3;
        ctx.stroke();

        ctx.fillStyle = "#3c2a18";
      }

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "700 12px 'Trebuchet MS', 'Segoe UI', sans-serif";
      ctx.fillText(label, rect.x + rect.w * 0.5, rect.y + rect.h * 0.5 + 0.5);
      ctx.restore();
    }

    function drawSidebar(state) {
      var sb = LAYOUT.sidebar;
      var maze = state.maze;

      ctx.save();
      roundRectPath(ctx, sb.x, sb.y, sb.w, sb.h, 10);
      ctx.clip();
      ctx.drawImage(sidebarParchment, sb.x, sb.y);
      ctx.restore();

      // Outer antique ink & gold frame
      roundRectPath(ctx, sb.x, sb.y, sb.w, sb.h, 10);
      ctx.strokeStyle = "#8a6a3f";
      ctx.lineWidth = 2;
      ctx.stroke();

      roundRectPath(ctx, sb.x + 6, sb.y + 6, sb.w - 12, sb.h - 12, 7);
      ctx.strokeStyle = "rgba(84, 58, 32, 0.35)";
      ctx.lineWidth = 1;
      ctx.stroke();

      // Sidebar Title Header
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.font = "700 22px Georgia, serif";
      ctx.fillStyle = "#2b1e12";
      ctx.fillText("LANTERNDEEP", sb.x + sb.w * 0.5, sb.y + 39);

      // Decorative rule beneath title
      ctx.strokeStyle = "rgba(92, 66, 38, 0.45)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(sb.x + 34, sb.y + 49);
      ctx.lineTo(sb.x + sb.w - 34, sb.y + 49);
      ctx.stroke();

      ctx.font = "700 14px Georgia, serif";
      ctx.fillStyle = "#16545c";
      ctx.fillText(
        "Depth " + maze.level.roman + " · " + maze.level.name,
        sb.x + sb.w * 0.5,
        sb.y + 71
      );

      ctx.font = "italic 12px Georgia, serif";
      ctx.fillStyle = "#5c462e";
      ctx.fillText(maze.level.subtitle, sb.x + sb.w * 0.5, sb.y + 89);

      // Parchment Minimap
      drawParchmentMinimap(state);

      // Objective & Shard Slot Card
      var obj = LAYOUT.objectiveCard;
      roundRectPath(ctx, obj.x, obj.y, obj.w, obj.h, 6);
      ctx.fillStyle = "rgba(255, 248, 232, 0.55)";
      ctx.fill();
      ctx.strokeStyle = "rgba(96, 70, 42, 0.42)";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.font = "700 11px 'Trebuchet MS', 'Segoe UI', sans-serif";
      ctx.fillStyle = "#5c442a";
      ctx.fillText("EXPEDITION OBJECTIVE", obj.x + 14, obj.y + 12);

      // Status pill
      var badgeW = 94;
      roundRectPath(ctx, obj.x + obj.w - badgeW - 12, obj.y + 9, badgeW, 20, 4);
      ctx.fillStyle = state.gateOpen ? "#125c61" : "rgba(154, 92, 26, 0.16)";
      ctx.fill();
      ctx.strokeStyle = state.gateOpen ? "#3be6cf" : "rgba(154, 92, 26, 0.55)";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "700 9.5px 'Trebuchet MS', 'Segoe UI', sans-serif";
      ctx.fillStyle = state.gateOpen ? "#d4fff8" : "#8b4b10";
      ctx.fillText(state.gateOpen ? "GATE OPEN" : "GATE SEALED", obj.x + obj.w - badgeW * 0.5 - 12, obj.y + 19.5);

      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.font = "13px Georgia, serif";
      ctx.fillStyle = "#2c1f13";
      if (state.gateOpen) {
        ctx.fillText("All Ember Shards recovered!", obj.x + 14, obj.y + 39);
        ctx.fillStyle = "#145d63";
        ctx.font = "700 13px Georgia, serif";
        ctx.fillText("Proceed to the glowing Cyan Gate.", obj.x + 14, obj.y + 59);
      } else {
        var rem = maze.shards.length - state.collectedShards;
        ctx.fillText(
          "Search dead ends for " + rem + " more Ember",
          obj.x + 14,
          obj.y + 39
        );
        ctx.fillText(
          (rem === 1 ? "Shard" : "Shards") + " to unseal the Cyan Exit Gate.",
          obj.x + 14,
          obj.y + 58
        );
      }

      // Visual Ember Shard slots
      var total = maze.shards.length;
      var slotSpacing = Math.min(32, (obj.w - 32) / Math.max(1, total));
      var slotsWidth = (total - 1) * slotSpacing;
      var startSlotX = obj.x + obj.w * 0.5 - slotsWidth * 0.5;
      var slotY = obj.y + 106;

      for (var i = 0; i < total; i++) {
        drawEmberIcon(startSlotX + i * slotSpacing, slotY, 9.5, i < state.collectedShards);
      }

      // Thin progress bar underneath
      var barX = obj.x + 16;
      var barY = obj.y + 136;
      var barW = obj.w - 32;
      var pct = total > 0 ? state.collectedShards / total : 0;

      roundRectPath(ctx, barX, barY, barW, 8, 4);
      ctx.fillStyle = "rgba(82, 60, 36, 0.18)";
      ctx.fill();

      if (pct > 0) {
        roundRectPath(ctx, barX, barY, Math.max(8, barW * pct), 8, 4);
        ctx.fillStyle = state.gateOpen ? "#22bfa9" : "#df8b28";
        ctx.fill();
      }

      // Controls & Quick Actions Card
      var ctrl = LAYOUT.controlsCard;
      roundRectPath(ctx, ctrl.x, ctrl.y, ctrl.w, ctrl.h, 6);
      ctx.fillStyle = "rgba(255, 248, 232, 0.52)";
      ctx.fill();
      ctx.strokeStyle = "rgba(96, 70, 42, 0.42)";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.font = "700 11px 'Trebuchet MS', 'Segoe UI', sans-serif";
      ctx.fillStyle = "#5c442a";
      ctx.fillText("NAVIGATOR CONTROLS", ctrl.x + 14, ctrl.y + 12);

      var rows = [
        ["WASD / Arrows", "Walk corridors"],
        ["Mouse Click", "Auto-pathfind"],
        ["Space", "Reveal Pulse (pierce walls)"],
        ["R / M", "Restart depth / Mute"]
      ];

      for (var r = 0; r < rows.length; r++) {
        var ry = ctrl.y + 36 + r * 26;
        roundRectPath(ctx, ctrl.x + 12, ry, 96, 20, 4);
        ctx.fillStyle = "rgba(58, 42, 26, 0.12)";
        ctx.fill();
        ctx.strokeStyle = "rgba(76, 54, 32, 0.35)";
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = "700 10.5px 'Trebuchet MS', 'Segoe UI', sans-serif";
        ctx.fillStyle = "#362516";
        ctx.fillText(rows[r][0], ctrl.x + 60, ry + 10.5);

        ctx.textAlign = "left";
        ctx.font = "12px Georgia, serif";
        ctx.fillStyle = "#412f1d";
        ctx.fillText(rows[r][1], ctrl.x + 116, ry + 10.5);
      }

      // Interactive Quick Buttons
      var btns = LAYOUT.buttons;
      drawSidebarButton(
        btns.pulse,
        "PULSE (" + state.pulsesLeft + ")",
        state.pulsesLeft > 0,
        state.hoverButton === "pulse",
        "pulse"
      );
      drawSidebarButton(
        btns.restart,
        "R",
        true,
        state.hoverButton === "restart",
        "parchment"
      );
      drawSidebarButton(
        btns.mute,
        Lanterndeep.Audio.isMuted() ? "MUTED" : "SFX",
        true,
        state.hoverButton === "mute",
        "parchment"
      );
    }

    function drawTitleOverlay(state) {
      var time = state.time;

      ctx.save();
      // Deep atmospheric translucent shroud over live softly lit maze
      var shroud = ctx.createRadialGradient(WIDTH * 0.5, HEIGHT * 0.45, 60, WIDTH * 0.5, HEIGHT * 0.5, 760);
      shroud.addColorStop(0, "rgba(6, 22, 31, 0.72)");
      shroud.addColorStop(1, "rgba(2, 9, 14, 0.91)");
      ctx.fillStyle = shroud;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);

      // Drifting bioluminescent & ember motes
      for (var i = 0; i < 24; i++) {
        var mx = ((i * 197 + time * (12 + (i % 5) * 4)) % (WIDTH + 40)) - 20;
        var my = ((i * 131 - time * (9 + (i % 3) * 5)) % HEIGHT + HEIGHT) % HEIGHT;
        var isCyan = i % 2 === 0;
        ctx.fillStyle = isCyan ? "rgba(74, 244, 220, 0.34)" : "rgba(255, 186, 78, 0.36)";
        ctx.beginPath();
        ctx.arc(mx, my, 1.8 + (i % 3) * 0.9, 0, Math.PI * 2);
        ctx.fill();
      }

      // Central parchment & deep-sea medallion card
      var cw = 660;
      var ch = 500;
      var cx = (WIDTH - cw) * 0.5;
      var cy = (HEIGHT - ch) * 0.5;

      ctx.save();
      roundRectPath(ctx, cx, cy, cw, ch, 14);
      ctx.clip();
      ctx.drawImage(modalParchment, cx, cy, cw, ch);
      ctx.restore();

      roundRectPath(ctx, cx, cy, cw, ch, 14);
      ctx.strokeStyle = "#d9b676";
      ctx.lineWidth = 3;
      ctx.stroke();

      roundRectPath(ctx, cx + 10, cy + 10, cw - 20, ch - 20, 9);
      ctx.strokeStyle = "rgba(86, 62, 36, 0.42)";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Compass emblem above title
      drawCompassRose(WIDTH * 0.5, cy + 56, 22, "#195c63");

      // Title
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.font = "700 48px Georgia, serif";
      ctx.fillStyle = "#1f150c";
      ctx.fillText("LANTERNDEEP", WIDTH * 0.5, cy + 132);

      ctx.font = "italic 700 20px Georgia, serif";
      ctx.fillStyle = "#165c63";
      ctx.fillText("The Sunken Maze", WIDTH * 0.5, cy + 162);

      // Ornate divider
      ctx.strokeStyle = "rgba(104, 76, 44, 0.5)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(cx + 90, cy + 182);
      ctx.lineTo(cx + cw - 90, cy + 182);
      ctx.stroke();

      // Premise copy
      ctx.font = "15.5px Georgia, serif";
      ctx.fillStyle = "#362717";
      ctx.fillText(
        "Descend as a Lantern Night-Walker across five drowned stone labyrinths.",
        WIDTH * 0.5,
        cy + 214
      );
      ctx.fillText(
        "Recover every Ember Shard hidden in dead ends to unseal the Cyan Exit Gate.",
        WIDTH * 0.5,
        cy + 238
      );

      // Three visual pillar cards
      var pillars = [
        { title: "Ember Shards", desc: "Hidden in dead ends", type: "ember" },
        { title: "Reveal Pulse", desc: "Space pierces stone", type: "pulse" },
        { title: "Cyan Exit Gate", desc: "Unseals when all lit", type: "exit" }
      ];

      var pw = 178;
      var ph = 110;
      var pGap = 18;
      var pStart = cx + (cw - (pw * 3 + pGap * 2)) * 0.5;
      var py = cy + 266;

      for (var k = 0; k < pillars.length; k++) {
        var px = pStart + k * (pw + pGap);
        roundRectPath(ctx, px, py, pw, ph, 8);
        ctx.fillStyle = "rgba(14, 38, 48, 0.9)";
        ctx.fill();
        ctx.strokeStyle = "rgba(216, 180, 118, 0.5)";
        ctx.lineWidth = 1.2;
        ctx.stroke();

        var icx = px + pw * 0.5;
        var icy = py + 34;
        if (pillars[k].type === "ember") {
          drawEmberIcon(icx, icy, 12, true);
        } else if (pillars[k].type === "pulse") {
          ctx.strokeStyle = "#52f4dc";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(icx, icy, 14, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(icx, icy, 7, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = "#c8fff7";
          ctx.beginPath();
          ctx.arc(icx, icy, 2.8, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.strokeStyle = "#5ef8e0";
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.arc(icx, icy + 2, 11, Math.PI, 0, false);
          ctx.lineTo(icx + 11, icy + 13);
          ctx.moveTo(icx - 11, icy + 2);
          ctx.lineTo(icx - 11, icy + 13);
          ctx.stroke();
          ctx.fillStyle = "rgba(74, 245, 222, 0.38)";
          ctx.beginPath();
          ctx.arc(icx, icy + 4, 8, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = "700 14px Georgia, serif";
        ctx.fillStyle = "#f2e4c8";
        ctx.fillText(pillars[k].title, icx, py + 72);

        ctx.font = "12px 'Trebuchet MS', 'Segoe UI', sans-serif";
        ctx.fillStyle = "#9ad2cc";
        ctx.fillText(pillars[k].desc, icx, py + 92);
      }

      // Controls strip
      ctx.textAlign = "center";
      ctx.font = "600 12.5px 'Trebuchet MS', 'Segoe UI', sans-serif";
      ctx.fillStyle = "#523d26";
      ctx.fillText(
        "WASD / Arrows: Move   •   Click: Auto-Path   •   Space: Reveal Pulse   •   R: Restart   •   M: Mute",
        WIDTH * 0.5,
        cy + 404
      );

      // Start CTA button
      var btn = LAYOUT.buttons.startAction;
      var hover = state.hoverButton === "startAction";
      roundRectPath(ctx, btn.x, btn.y, btn.w, btn.h, 8);
      var bGrad = ctx.createLinearGradient(btn.x, btn.y, btn.x, btn.y + btn.h);
      bGrad.addColorStop(0, hover ? "#1f787e" : "#155e66");
      bGrad.addColorStop(1, hover ? "#0f4b52" : "#0b3940");
      ctx.fillStyle = bGrad;
      ctx.fill();
      ctx.strokeStyle = hover ? "#82fff0" : "#4ee8d2";
      ctx.lineWidth = 2.2;
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "700 18px Georgia, serif";
      ctx.fillStyle = "#f4fffd";
      ctx.fillText("DESCEND INTO THE MAZE", btn.x + btn.w * 0.5, btn.y + btn.h * 0.5 + 1);

      ctx.restore();
    }

    function computeRank(exploredPct, elapsed, level) {
      var targetTime = 24 + level.id * 22;
      if (exploredPct >= 80 && elapsed <= targetTime * 1.45) {
        return { grade: "S", title: "Abyssal Cartographer" };
      }
      if (elapsed <= targetTime * 1.65 || exploredPct >= 70) {
        return { grade: "A", title: "Master Lantern-Bearer" };
      }
      return { grade: "B", title: "Tidewalker Navigator" };
    }

    function drawSummaryOverlay(state) {
      var isVictory = state.mode === "VICTORY";
      var maze = state.maze;
      var exploredPct = Lanterndeep.Maze.getExplorationPercent(maze);
      var rank = computeRank(exploredPct, state.elapsed, maze.level);

      ctx.save();
      ctx.fillStyle = "rgba(3, 12, 18, 0.78)";
      ctx.fillRect(0, 0, WIDTH, HEIGHT);

      var cw = 620;
      var ch = 468;
      var cx = (WIDTH - cw) * 0.5;
      var cy = (HEIGHT - ch) * 0.5;

      ctx.save();
      roundRectPath(ctx, cx, cy, cw, ch, 14);
      ctx.clip();
      ctx.drawImage(modalParchment, cx, cy, cw, ch);
      ctx.restore();

      roundRectPath(ctx, cx, cy, cw, ch, 14);
      ctx.strokeStyle = isVictory ? "#56f2dc" : "#d9b676";
      ctx.lineWidth = 3;
      ctx.stroke();

      roundRectPath(ctx, cx + 10, cy + 10, cw - 20, ch - 20, 9);
      ctx.strokeStyle = "rgba(86, 62, 36, 0.42)";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.font = "700 12px 'Trebuchet MS', 'Segoe UI', sans-serif";
      ctx.fillStyle = "#165e65";
      ctx.fillText(
        isVictory
          ? "ALL FIVE DEPTHS CONQUERED"
          : "DEPTH " + maze.level.roman + " OF V CLEARED",
        WIDTH * 0.5,
        cy + 48
      );

      ctx.font = "700 34px Georgia, serif";
      ctx.fillStyle = "#22160c";
      ctx.fillText(
        isVictory ? "Sovereign of Lanterndeep" : maze.level.name + " Cleared",
        WIDTH * 0.5,
        cy + 88
      );

      ctx.font = "italic 15px Georgia, serif";
      ctx.fillStyle = "#523e28";
      ctx.fillText(
        isVictory
          ? "Your lantern has illuminated the deepest vault of the sunken labyrinth."
          : "The Cyan Gate sealed behind you as the stairwell opened deeper below.",
        WIDTH * 0.5,
        cy + 116
      );

      // Rank Seal
      var sealX = WIDTH * 0.5;
      var sealY = cy + 168;
      ctx.fillStyle = "#124c54";
      ctx.strokeStyle = "#d9b676";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(sealX, sealY, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "700 28px Georgia, serif";
      ctx.fillStyle = "#92fff0";
      ctx.fillText(isVictory ? "★" : rank.grade, sealX, sealY + 1);

      ctx.font = "700 14px Georgia, serif";
      ctx.fillStyle = "#2c1e12";
      ctx.fillText(
        isVictory ? "Grand Cartographer of the Abyss" : "Seal: " + rank.title,
        WIDTH * 0.5,
        cy + 216
      );

      // 4 Stat boxes
      var stats;
      if (isVictory) {
        var avgChart = Math.round(state.campaign.totalExploration / Lanterndeep.LEVELS.length);
        stats = [
          { label: "TOTAL TIME", value: formatTime(state.campaign.totalTime) },
          { label: "TOTAL STEPS", value: String(state.campaign.totalSteps) },
          { label: "ALL SHARDS", value: String(state.campaign.totalShards) },
          { label: "AVG CHARTED", value: avgChart + "%" }
        ];
      } else {
        stats = [
          { label: "STAGE TIME", value: formatTime(state.elapsed) },
          { label: "STEPS TAKEN", value: String(state.steps) },
          { label: "SHARDS LIT", value: state.collectedShards + " / " + maze.shards.length },
          { label: "CHARTED", value: exploredPct + "%" }
        ];
      }

      var sw = 128;
      var sh = 74;
      var sGap = 14;
      var sxStart = cx + (cw - (sw * 4 + sGap * 3)) * 0.5;
      var sy = cy + 244;

      for (var i = 0; i < stats.length; i++) {
        var sx = sxStart + i * (sw + sGap);
        roundRectPath(ctx, sx, sy, sw, sh, 7);
        ctx.fillStyle = "rgba(14, 38, 48, 0.9)";
        ctx.fill();
        ctx.strokeStyle = "rgba(210, 174, 112, 0.45)";
        ctx.lineWidth = 1.2;
        ctx.stroke();

        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.font = "700 10px 'Trebuchet MS', 'Segoe UI', sans-serif";
        ctx.fillStyle = "#a3ccc7";
        ctx.fillText(stats[i].label, sx + sw * 0.5, sy + 14);

        ctx.textBaseline = "middle";
        ctx.font = "700 22px Georgia, serif";
        ctx.fillStyle = "#f4e5c8";
        ctx.fillText(stats[i].value, sx + sw * 0.5, sy + 49);
      }

      // Primary action button
      var pBtn = LAYOUT.buttons.modalPrimary;
      var pHover = state.hoverButton === "modalPrimary";
      roundRectPath(ctx, pBtn.x, pBtn.y, pBtn.w, pBtn.h, 8);
      var pGrad = ctx.createLinearGradient(pBtn.x, pBtn.y, pBtn.x, pBtn.y + pBtn.h);
      pGrad.addColorStop(0, pHover ? "#1e7a80" : "#145d64");
      pGrad.addColorStop(1, pHover ? "#0f4b52" : "#0b3940");
      ctx.fillStyle = pGrad;
      ctx.fill();
      ctx.strokeStyle = pHover ? "#84fff0" : "#4ee8d2";
      ctx.lineWidth = 2.2;
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "700 17px Georgia, serif";
      ctx.fillStyle = "#f4fffd";
      ctx.fillText(
        isVictory ? "BEGIN NEW EXPEDITION" : "DESCEND TO DEPTH " + Lanterndeep.LEVELS[state.levelIndex + 1].roman,
        pBtn.x + pBtn.w * 0.5,
        pBtn.y + pBtn.h * 0.5 + 1
      );

      // Secondary action button
      var sBtn = LAYOUT.buttons.modalSecondary;
      var sHover = state.hoverButton === "modalSecondary";
      roundRectPath(ctx, sBtn.x, sBtn.y, sBtn.w, sBtn.h, 6);
      ctx.fillStyle = sHover ? "rgba(86, 62, 36, 0.22)" : "rgba(86, 62, 36, 0.1)";
      ctx.fill();
      ctx.strokeStyle = "rgba(86, 62, 36, 0.45)";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.font = "700 12.5px 'Trebuchet MS', 'Segoe UI', sans-serif";
      ctx.fillStyle = "#3f2d1b";
      ctx.fillText(
        isVictory ? "RETURN TO COVER" : "REPLAY THIS DEPTH (R)",
        sBtn.x + sBtn.w * 0.5,
        sBtn.y + sBtn.h * 0.5 + 0.5
      );

      ctx.restore();
    }

    function render(state, dt) {
      var metrics = updateCamera(state.maze, {
        x: state.player.renderX,
        y: state.player.renderY
      }, dt);

      drawBackgroundFrame();
      drawTopHud(state);
      drawMazeViewport(state, metrics);
      drawSidebar(state);

      if (state.mode === "TITLE") {
        drawTitleOverlay(state);
      } else if (state.mode === "LEVEL_CLEAR" || state.mode === "VICTORY") {
        drawSummaryOverlay(state);
      }
    }

    return {
      LAYOUT: LAYOUT,
      render: render,
      resetCamera: resetCamera,
      screenToTile: screenToTile
    };
  }

  Lanterndeep.Renderer = {
    create: createRenderer,
    LAYOUT: LAYOUT
  };
})(window);
