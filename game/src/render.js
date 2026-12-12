// Lanterndeep renderer.
//
// The frame is painted in strict back-to-front passes so that light can
// be composited over the finished stonework:
//
//   1. backdrop wash + drifting silt motes
//   2. floor slabs (tone variation, puddles, cracks)
//   3. wall blocks with a raised cap and a shadowed front face
//   4. set dressing: moss, runes, the exit gate, ember shards
//   5. route dots, footstep ripples, the lantern-bearer, particles
//   6. darkness sheet with a radial lantern cut-out and pulse rings
//   7. chrome: stat strip, parchment sidebar, banner, modals
//
// Everything is drawn with plain Canvas2D paths; there are no image
// assets, so the game folder stays fully offline.
(function (global) {
  "use strict";

  var root = (global.Lanterndeep = global.Lanterndeep || {});

  // ------------------------------------------------------------------
  // Geometry. The canvas is a fixed 1280x800 stage; CSS scales it.
  // ------------------------------------------------------------------
  var STAGE_W = 1280;
  var STAGE_H = 800;
  var MARGIN = 14;

  var VIEW = { x: MARGIN, y: 92, w: 892, h: STAGE_H - 92 - MARGIN };
  var SIDE = { x: VIEW.x + VIEW.w + 12, y: MARGIN, w: STAGE_W - VIEW.w - MARGIN * 2 - 12, h: STAGE_H - MARGIN * 2 };
  var STRIP = { x: MARGIN, y: MARGIN, w: VIEW.w, h: 66 };

  var MAP_BOX = { x: SIDE.x + 18, y: SIDE.y + 108, w: SIDE.w - 36, h: 272 };
  var GOAL_BOX = { x: SIDE.x + 18, y: MAP_BOX.y + MAP_BOX.h + 14, w: SIDE.w - 36, h: 138 };
  var KEYS_BOX = { x: SIDE.x + 18, y: GOAL_BOX.y + GOAL_BOX.h + 14, w: SIDE.w - 36, h: 148 };

  var BUTTONS = {
    pulse: { x: SIDE.x + 18, y: STAGE_H - MARGIN - 52, w: 150, h: 44 },
    restart: { x: SIDE.x + 178, y: STAGE_H - MARGIN - 52, w: 66, h: 44 },
    mute: { x: SIDE.x + 254, y: STAGE_H - MARGIN - 52, w: 72, h: 44 },
    startAction: { x: STAGE_W / 2 - 170, y: 598, w: 340, h: 56 },
    modalPrimary: { x: STAGE_W / 2 - 252, y: 548, w: 244, h: 52 },
    modalSecondary: { x: STAGE_W / 2 + 8, y: 548, w: 244, h: 52 }
  };

  var LAYOUT = {
    width: STAGE_W,
    height: STAGE_H,
    view: VIEW,
    sidebar: SIDE,
    buttons: BUTTONS
  };

  // ------------------------------------------------------------------
  // Palette: deep teal stone, brass trim, parchment, ember, cyan gate.
  // ------------------------------------------------------------------
  var INK = {
    abyss: "#04121b",
    deepWater: "#08222f",
    floorA: "#17333f",
    floorB: "#10262f",
    floorEdge: "rgba(4, 14, 20, 0.55)",
    wallCap: "#2c4b57",
    wallCapLit: "#3d6371",
    wallFace: "#162e38",
    wallFaceDark: "#0c1e27",
    mortar: "rgba(5, 16, 22, 0.6)",
    brass: "#c8a468",
    brassDim: "rgba(200, 164, 104, 0.45)",
    parchment: "#e9dcbf",
    parchmentShade: "#d9c69e",
    parchmentInk: "#3a2d1c",
    parchmentSoft: "#6d5836",
    ember: "#ffb84d",
    emberCore: "#fff3d6",
    gate: "#4fe8d8",
    gateDeep: "#0b6e66",
    cream: "#f2e7cd",
    muted: "#9db8b4"
  };

  var SERIF = "Georgia, 'Times New Roman', serif";
  var SANS = "'Segoe UI', 'Helvetica Neue', Arial, sans-serif";

  // ------------------------------------------------------------------
  // Small numeric / colour helpers.
  // ------------------------------------------------------------------
  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function mixHex(hexA, hexB, t) {
    var a = parseInt(hexA.slice(1), 16);
    var b = parseInt(hexB.slice(1), 16);
    var r = Math.round(lerp((a >> 16) & 255, (b >> 16) & 255, t));
    var g = Math.round(lerp((a >> 8) & 255, (b >> 8) & 255, t));
    var bl = Math.round(lerp(a & 255, b & 255, t));
    return "rgb(" + r + "," + g + "," + bl + ")";
  }

  function rgba(hex, alpha) {
    var n = parseInt(hex.slice(1), 16);
    return (
      "rgba(" + ((n >> 16) & 255) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + alpha + ")"
    );
  }

  function fmtClock(seconds) {
    var whole = Math.max(0, Math.floor(seconds));
    var mm = Math.floor(whole / 60);
    var ss = whole % 60;
    return (mm < 10 ? "0" : "") + mm + ":" + (ss < 10 ? "0" : "") + ss;
  }

  // Deterministic per-tile jitter so stonework does not shimmer.
  function tileHash(x, y, salt) {
    var h = (x * 374761393 + y * 668265263 + salt * 2246822519) >>> 0;
    h = (h ^ (h >> 13)) >>> 0;
    h = Math.imul(h, 1274126177) >>> 0;
    return ((h ^ (h >> 16)) >>> 0) / 4294967295;
  }

  // ------------------------------------------------------------------
  // Path helpers.
  // ------------------------------------------------------------------
  function roundRectPath(ctx, x, y, w, h, r) {
    var rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.arcTo(x + w, y, x + w, y + rad, rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.arcTo(x + w, y + h, x + w - rad, y + h, rad);
    ctx.lineTo(x + rad, y + h);
    ctx.arcTo(x, y + h, x, y + h - rad, rad);
    ctx.lineTo(x, y + rad);
    ctx.arcTo(x, y, x + rad, y, rad);
    ctx.closePath();
  }

  function diamondPath(ctx, cx, cy, rx, ry) {
    ctx.beginPath();
    ctx.moveTo(cx, cy - ry);
    ctx.lineTo(cx + rx, cy);
    ctx.lineTo(cx, cy + ry);
    ctx.lineTo(cx - rx, cy);
    ctx.closePath();
  }

  function text(ctx, str, x, y, font, fill, align) {
    ctx.font = font;
    ctx.fillStyle = fill;
    ctx.textAlign = align || "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(str, x, y);
  }

  function wrapLines(ctx, str, maxWidth) {
    var words = str.split(" ");
    var lines = [];
    var current = "";
    for (var i = 0; i < words.length; i++) {
      var trial = current ? current + " " + words[i] : words[i];
      if (ctx.measureText(trial).width > maxWidth && current) {
        lines.push(current);
        current = words[i];
      } else {
        current = trial;
      }
    }
    if (current) lines.push(current);
    return lines;
  }

  // ------------------------------------------------------------------
  // Renderer factory.
  // ------------------------------------------------------------------
  function createRenderer(canvas) {
    var ctx = canvas.getContext("2d");

    // Off-screen sheet reused for the darkness / lantern cut-out pass.
    var shade = document.createElement("canvas");
    shade.width = STAGE_W;
    shade.height = STAGE_H;
    var shadeCtx = shade.getContext("2d");

    // Camera state: the whole maze is fitted into VIEW, with a gentle
    // lean toward the player so big depths feel less static.
    var cam = { tile: 32, ox: VIEW.x, oy: VIEW.y, leanX: 0, leanY: 0 };

    function fitCamera(maze) {
      var tile = Math.min(VIEW.w / maze.cols, VIEW.h / maze.rows);
      cam.tile = tile;
      cam.ox = VIEW.x + (VIEW.w - tile * maze.cols) / 2;
      cam.oy = VIEW.y + (VIEW.h - tile * maze.rows) / 2;
    }

    function resetCamera() {
      cam.leanX = 0;
      cam.leanY = 0;
    }

    function tileToPx(tx, ty) {
      return { x: cam.ox + tx * cam.tile, y: cam.oy + ty * cam.tile };
    }

    function screenToTile(maze, px, py) {
      if (!maze) return null;
      // Clicks on the parchment chart route the walker too.
      var chart = chartGeometry(maze);
      if (px >= chart.x && px <= chart.x + chart.w && py >= chart.y && py <= chart.y + chart.h) {
        var cx = Math.floor((px - chart.x) / chart.cell);
        var cy = Math.floor((py - chart.y) / chart.cell);
        if (cx >= 0 && cy >= 0 && cx < maze.cols && cy < maze.rows) return { x: cx, y: cy };
        return null;
      }
      var tx = Math.floor((px - cam.ox) / cam.tile);
      var ty = Math.floor((py - cam.oy) / cam.tile);
      if (tx < 0 || ty < 0 || tx >= maze.cols || ty >= maze.rows) return null;
      return { x: tx, y: ty };
    }

    function chartGeometry(maze) {
      var inner = { x: MAP_BOX.x + 14, y: MAP_BOX.y + 34, w: MAP_BOX.w - 28, h: MAP_BOX.h - 66 };
      var cell = Math.min(inner.w / maze.cols, inner.h / maze.rows);
      return {
        x: inner.x + (inner.w - cell * maze.cols) / 2,
        y: inner.y + (inner.h - cell * maze.rows) / 2,
        w: cell * maze.cols,
        h: cell * maze.rows,
        cell: cell
      };
    }

    // --------------------------------------------------------------
    // Pass 1: backdrop.
    // --------------------------------------------------------------
    function paintBackdrop(state) {
      var grad = ctx.createRadialGradient(430, 330, 120, 430, 380, 980);
      grad.addColorStop(0, "#0c2733");
      grad.addColorStop(0.55, INK.deepWater);
      grad.addColorStop(1, INK.abyss);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);

      // Slow silt motes drifting through the flooded hall.
      ctx.save();
      for (var i = 0; i < 46; i++) {
        var seed = tileHash(i, 7, 31);
        var mx = (seed * STAGE_W + state.time * (4 + seed * 7)) % STAGE_W;
        var my = (tileHash(i, 13, 17) * STAGE_H + Math.sin(state.time * 0.4 + i) * 9 + STAGE_H) % STAGE_H;
        ctx.globalAlpha = 0.05 + seed * 0.1;
        ctx.fillStyle = "#bfe6da";
        ctx.beginPath();
        ctx.arc(mx, my, 0.8 + seed * 1.7, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Brass frame around the play field.
      roundRectPath(ctx, VIEW.x - 3, VIEW.y - 3, VIEW.w + 6, VIEW.h + 6, 8);
      ctx.strokeStyle = INK.brassDim;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      drawCornerTicks(VIEW.x - 3, VIEW.y - 3, VIEW.w + 6, VIEW.h + 6);
    }

    function drawCornerTicks(x, y, w, h) {
      var len = 16;
      ctx.strokeStyle = INK.brass;
      ctx.lineWidth = 2.4;
      var corners = [
        [x, y, 1, 1],
        [x + w, y, -1, 1],
        [x, y + h, 1, -1],
        [x + w, y + h, -1, -1]
      ];
      for (var i = 0; i < corners.length; i++) {
        var c = corners[i];
        ctx.beginPath();
        ctx.moveTo(c[0] + c[2] * len, c[1]);
        ctx.lineTo(c[0], c[1]);
        ctx.lineTo(c[0], c[1] + c[3] * len);
        ctx.stroke();
      }
    }

    // --------------------------------------------------------------
    // Pass 2: floor slabs.
    // --------------------------------------------------------------
    function paintFloors(state) {
      var maze = state.maze;
      var t = cam.tile;
      for (var y = 0; y < maze.rows; y++) {
        for (var x = 0; x < maze.cols; x++) {
          if (maze.grid[y][x] !== 0) continue;
          var p = tileToPx(x, y);
          var decor = maze.decor[y][x];
          var seen = maze.explored[y][x];
          var base = (x + y) % 2 === 0 ? INK.floorA : INK.floorB;
          var tone = clamp(0.5 + decor.tone * 0.22, 0, 1);
          ctx.fillStyle = seen ? mixHex(base, "#1f4552", tone * 0.55) : "#0a1c26";
          ctx.fillRect(p.x, p.y, t + 0.6, t + 0.6);
          if (!seen) continue;

          // Slab seams.
          ctx.strokeStyle = INK.floorEdge;
          ctx.lineWidth = 1;
          ctx.strokeRect(p.x + 0.5, p.y + 0.5, t - 1, t - 1);

          if (decor.puddle) paintPuddle(p.x, p.y, t, decor, state.time);
          if (decor.crack) paintCrack(x, y, p.x, p.y, t);
          if (decor.moss > 0) paintMoss(x, y, p.x, p.y, t, decor.moss * 0.5, decor.mossCorner);
        }
      }
    }

    function paintPuddle(px, py, t, decor, time) {
      var shimmer = 0.5 + 0.5 * Math.sin(time * 1.6 + decor.puddlePhase);
      ctx.save();
      ctx.globalAlpha = 0.16 + shimmer * 0.13;
      ctx.fillStyle = "#7fd8cf";
      ctx.beginPath();
      ctx.ellipse(px + t * 0.5, py + t * 0.58, t * 0.34, t * 0.17, 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.1 + shimmer * 0.12;
      ctx.fillStyle = "#e8fff8";
      ctx.beginPath();
      ctx.ellipse(px + t * 0.42, py + t * 0.52, t * 0.16, t * 0.06, 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    function paintCrack(tx, ty, px, py, t) {
      ctx.save();
      ctx.strokeStyle = "rgba(3, 10, 15, 0.5)";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      var cx = px + t * (0.25 + tileHash(tx, ty, 3) * 0.5);
      var cy = py + t * 0.2;
      ctx.moveTo(cx, cy);
      for (var i = 0; i < 3; i++) {
        cx += (tileHash(tx, ty, 5 + i) - 0.5) * t * 0.42;
        cy += t * 0.24;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
      ctx.restore();
    }

    function paintMoss(tx, ty, px, py, t, strength, corner) {
      var anchors = [
        [0.16, 0.16],
        [0.84, 0.16],
        [0.84, 0.84],
        [0.16, 0.84]
      ];
      var a = anchors[corner % 4];
      ctx.save();
      for (var i = 0; i < 5; i++) {
        var jx = (tileHash(tx, ty, 40 + i) - 0.5) * t * 0.3;
        var jy = (tileHash(tx, ty, 60 + i) - 0.5) * t * 0.3;
        ctx.globalAlpha = strength * (0.16 + tileHash(tx, ty, 80 + i) * 0.2);
        ctx.fillStyle = i % 2 ? "#2e6b4f" : "#3f8a5f";
        ctx.beginPath();
        ctx.arc(px + t * a[0] + jx, py + t * a[1] + jy, t * (0.07 + tileHash(tx, ty, 90 + i) * 0.09), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // --------------------------------------------------------------
    // Pass 3: walls. Each block gets a lit cap; blocks bordering open
    // floor to the south also show a front face, giving the maze its
    // shallow relief.
    // --------------------------------------------------------------
    function paintWalls(state) {
      var maze = state.maze;
      var t = cam.tile;
      var lift = Math.max(3, t * 0.16);
      for (var y = 0; y < maze.rows; y++) {
        for (var x = 0; x < maze.cols; x++) {
          if (maze.grid[y][x] !== 1) continue;
          var p = tileToPx(x, y);
          var decor = maze.decor[y][x];
          var seen = maze.explored[y][x];
          var glow = maze.pulseGlow[y][x];
          var lamp = maze.light[y][x];

          var southOpen = y + 1 < maze.rows && maze.grid[y + 1][x] === 0;
          if (southOpen) {
            var faceGrad = ctx.createLinearGradient(0, p.y + t - lift, 0, p.y + t + lift * 0.4);
            faceGrad.addColorStop(0, seen ? INK.wallFace : "#08161f");
            faceGrad.addColorStop(1, INK.wallFaceDark);
            ctx.fillStyle = faceGrad;
            ctx.fillRect(p.x, p.y + t - lift, t + 0.6, lift * 1.4);
          }

          var capTone = clamp(0.35 + decor.tone * 0.2 + lamp * 0.45 + glow * 0.3, 0, 1);
          ctx.fillStyle = seen ? mixHex(INK.wallCap, INK.wallCapLit, capTone) : "#0d212c";
          ctx.fillRect(p.x, p.y, t + 0.6, t - (southOpen ? lift : 0) + 0.6);

          if (!seen) continue;
          paintBrickCourses(x, y, p.x, p.y, t, decor.brickOffset);
          if (decor.moss > 0) paintMoss(x, y, p.x, p.y, t, decor.moss, decor.mossCorner);
          if (decor.rune) paintRune(p.x + t / 2, p.y + t / 2, t, state.time, lamp);
        }
      }
    }

    function paintBrickCourses(tx, ty, px, py, t, offset) {
      ctx.save();
      ctx.strokeStyle = INK.mortar;
      ctx.lineWidth = 1;
      var rows = 3;
      for (var r = 1; r < rows; r++) {
        var yy = py + (t / rows) * r;
        ctx.beginPath();
        ctx.moveTo(px, yy);
        ctx.lineTo(px + t, yy);
        ctx.stroke();
      }
      for (var r2 = 0; r2 < rows; r2++) {
        var shift = (r2 % 2 === 0 ? offset : 1 - offset) * t;
        var top = py + (t / rows) * r2;
        ctx.beginPath();
        ctx.moveTo(px + shift, top);
        ctx.lineTo(px + shift, top + t / rows);
        ctx.stroke();
        if (tileHash(tx, ty, 120 + r2) > 0.55) {
          var second = px + ((shift + t * 0.5) % t);
          ctx.beginPath();
          ctx.moveTo(second, top);
          ctx.lineTo(second, top + t / rows);
          ctx.stroke();
        }
      }
      // A worn highlight along the cap's north edge.
      ctx.strokeStyle = "rgba(190, 226, 220, 0.16)";
      ctx.beginPath();
      ctx.moveTo(px, py + 0.8);
      ctx.lineTo(px + t, py + 0.8);
      ctx.stroke();
      ctx.restore();
    }

    function paintRune(cx, cy, t, time, lamp) {
      var pulse = 0.55 + 0.45 * Math.sin(time * 2.1 + cx * 0.05);
      ctx.save();
      ctx.globalAlpha = (0.25 + lamp * 0.6) * pulse;
      ctx.strokeStyle = INK.gate;
      ctx.lineWidth = Math.max(1.2, t * 0.045);
      var r = t * 0.2;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx, cy + r);
      ctx.moveTo(cx - r * 0.7, cy - r * 0.35);
      ctx.lineTo(cx + r * 0.7, cy - r * 0.35);
      ctx.stroke();
      ctx.restore();
    }

    // --------------------------------------------------------------
    // Pass 4: the exit gate and ember shards.
    // --------------------------------------------------------------
    function paintGate(state) {
      var maze = state.maze;
      var t = cam.tile;
      var p = tileToPx(maze.exit.x, maze.exit.y);
      var cx = p.x + t / 2;
      var baseY = p.y + t * 0.94;
      var archW = t * 0.78;
      var archH = t * 1.02;
      var open = state.gateOpen;
      var known = maze.explored[maze.exit.y][maze.exit.x] || open;
      if (!known) return;

      ctx.save();
      // Beacon column so the goal reads from across the hall.
      if (open) {
        var beam = ctx.createLinearGradient(0, p.y - t * 2.4, 0, baseY);
        beam.addColorStop(0, "rgba(79, 232, 216, 0)");
        beam.addColorStop(1, "rgba(79, 232, 216, 0.34)");
        ctx.fillStyle = beam;
        ctx.fillRect(cx - archW * 0.3, p.y - t * 2.4, archW * 0.6, t * 3.34);
      }

      // Stone arch frame.
      ctx.fillStyle = "#24424e";
      ctx.beginPath();
      ctx.moveTo(cx - archW / 2, baseY);
      ctx.lineTo(cx - archW / 2, baseY - archH * 0.55);
      ctx.quadraticCurveTo(cx - archW / 2, baseY - archH, cx, baseY - archH);
      ctx.quadraticCurveTo(cx + archW / 2, baseY - archH, cx + archW / 2, baseY - archH * 0.55);
      ctx.lineTo(cx + archW / 2, baseY);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = open ? INK.gate : INK.brassDim;
      ctx.lineWidth = 2;
      ctx.stroke();

      // Portal surface: swirling cyan when unsealed, barred stone when not.
      var innerW = archW * 0.72;
      var innerH = archH * 0.88;
      ctx.beginPath();
      ctx.moveTo(cx - innerW / 2, baseY);
      ctx.lineTo(cx - innerW / 2, baseY - innerH * 0.55);
      ctx.quadraticCurveTo(cx - innerW / 2, baseY - innerH, cx, baseY - innerH);
      ctx.quadraticCurveTo(cx + innerW / 2, baseY - innerH, cx + innerW / 2, baseY - innerH * 0.55);
      ctx.lineTo(cx + innerW / 2, baseY);
      ctx.closePath();
      if (open) {
        var swirl = ctx.createRadialGradient(cx, baseY - innerH * 0.45, 2, cx, baseY - innerH * 0.45, innerH * 0.75);
        swirl.addColorStop(0, "#d8fff6");
        swirl.addColorStop(0.45, INK.gate);
        swirl.addColorStop(1, INK.gateDeep);
        ctx.fillStyle = swirl;
        ctx.fill();
        ctx.clip();
        ctx.strokeStyle = "rgba(255,255,255,0.5)";
        ctx.lineWidth = 1.6;
        for (var i = 0; i < 3; i++) {
          var rr = innerW * (0.16 + i * 0.13) + Math.sin(state.time * 2.4 + i * 1.7) * 2;
          ctx.beginPath();
          ctx.ellipse(cx, baseY - innerH * 0.45, rr, rr * 1.5, 0.35, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else {
        ctx.fillStyle = "#10262f";
        ctx.fill();
        ctx.clip();
        ctx.strokeStyle = "rgba(200, 164, 104, 0.75)";
        ctx.lineWidth = Math.max(2, t * 0.07);
        for (var b = -1; b <= 1; b++) {
          ctx.beginPath();
          ctx.moveTo(cx + b * innerW * 0.28, baseY);
          ctx.lineTo(cx + b * innerW * 0.28, baseY - innerH);
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.moveTo(cx - innerW / 2, baseY - innerH * 0.42);
        ctx.lineTo(cx + innerW / 2, baseY - innerH * 0.42);
        ctx.stroke();
      }
      ctx.restore();

      // Keystone gem mirrors the seal state.
      ctx.save();
      diamondPath(ctx, cx, baseY - archH - t * 0.04, t * 0.11, t * 0.16);
      ctx.fillStyle = open ? INK.gate : "#5c4a2c";
      ctx.shadowColor = open ? INK.gate : "transparent";
      ctx.shadowBlur = open ? 14 : 0;
      ctx.fill();
      ctx.restore();

      if (!open) {
        text(ctx, "SEALED", cx, baseY + t * 0.34, "700 " + Math.max(9, t * 0.3) + "px " + SANS, rgba(INK.brass, 0.9), "center");
      }
    }

    function paintShards(state) {
      var maze = state.maze;
      var t = cam.tile;
      for (var i = 0; i < maze.shards.length; i++) {
        var sh = maze.shards[i];
        if (sh.collected || !maze.explored[sh.y][sh.x]) continue;
        var p = tileToPx(sh.x, sh.y);
        var bob = Math.sin(state.time * 2.6 + sh.phase) * t * 0.06;
        var cx = p.x + t / 2;
        var cy = p.y + t / 2 + bob;

        ctx.save();
        var halo = ctx.createRadialGradient(cx, cy, 1, cx, cy, t * 0.85);
        halo.addColorStop(0, "rgba(255, 184, 77, 0.5)");
        halo.addColorStop(1, "rgba(255, 184, 77, 0)");
        ctx.fillStyle = halo;
        ctx.fillRect(cx - t * 0.85, cy - t * 0.85, t * 1.7, t * 1.7);

        // Plinth ring on the floor beneath the shard.
        ctx.strokeStyle = "rgba(255, 184, 77, 0.55)";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(cx, p.y + t * 0.82, t * 0.3, t * 0.11, 0, 0, Math.PI * 2);
        ctx.stroke();

        diamondPath(ctx, cx, cy, t * 0.17, t * 0.27);
        var body = ctx.createLinearGradient(cx, cy - t * 0.27, cx, cy + t * 0.27);
        body.addColorStop(0, INK.emberCore);
        body.addColorStop(0.5, INK.ember);
        body.addColorStop(1, "#c96a1e");
        ctx.fillStyle = body;
        ctx.shadowColor = INK.ember;
        ctx.shadowBlur = 16;
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = "rgba(255, 243, 214, 0.85)";
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(cx, cy - t * 0.27);
        ctx.lineTo(cx, cy + t * 0.27);
        ctx.strokeStyle = "rgba(160, 84, 20, 0.55)";
        ctx.stroke();
        ctx.restore();
      }
    }

    // --------------------------------------------------------------
    // Pass 5: route, ripples, bearer, particles.
    // --------------------------------------------------------------
    function paintRoute(state) {
      if (!state.path || state.path.length === 0) return;
      var t = cam.tile;
      ctx.save();
      for (var i = 0; i < state.path.length; i++) {
        var node = state.path[i];
        var p = tileToPx(node.x, node.y);
        var fade = 1 - i / (state.path.length + 2);
        ctx.globalAlpha = 0.25 + fade * 0.55;
        ctx.fillStyle = INK.gate;
        ctx.beginPath();
        ctx.arc(p.x + t / 2, p.y + t / 2, Math.max(2.2, t * 0.09), 0, Math.PI * 2);
        ctx.fill();
      }
      var last = state.path[state.path.length - 1];
      var lp = tileToPx(last.x, last.y);
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = INK.gate;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(lp.x + t / 2, lp.y + t / 2, t * 0.3 + Math.sin(state.time * 5) * 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    function paintRipples(state) {
      var t = cam.tile;
      ctx.save();
      for (var i = 0; i < state.ripples.length; i++) {
        var rip = state.ripples[i];
        var p = tileToPx(rip.x, rip.y);
        ctx.globalAlpha = clamp(rip.alpha, 0, 1) * 0.6;
        ctx.strokeStyle = "#9fe8dc";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(p.x + t / 2, p.y + t * 0.78, rip.radius * t, rip.radius * t * 0.42, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    function paintBearer(state) {
      var t = cam.tile;
      var pl = state.player;
      var p = tileToPx(pl.renderX, pl.renderY);
      var cx = p.x + t / 2;
      var bob = pl.moving ? Math.abs(Math.sin(state.time * 16)) * t * 0.05 : Math.sin(state.time * 2.2) * t * 0.02;
      var feetY = p.y + t * 0.9 - bob;
      var facing = pl.facingX !== 0 ? pl.facingX : 1;

      ctx.save();
      // Ground shadow.
      ctx.globalAlpha = 0.42;
      ctx.fillStyle = "#02090f";
      ctx.beginPath();
      ctx.ellipse(cx, p.y + t * 0.92, t * 0.3, t * 0.11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;

      // Cloak: a tapered bell with a brass hem.
      var cloakTop = feetY - t * 0.78;
      var cloakGrad = ctx.createLinearGradient(cx, cloakTop, cx, feetY);
      cloakGrad.addColorStop(0, "#2b5a66");
      cloakGrad.addColorStop(1, "#12303c");
      ctx.fillStyle = cloakGrad;
      ctx.beginPath();
      ctx.moveTo(cx, cloakTop);
      ctx.quadraticCurveTo(cx + t * 0.34, feetY - t * 0.34, cx + t * 0.3, feetY);
      ctx.quadraticCurveTo(cx, feetY + t * 0.07, cx - t * 0.3, feetY);
      ctx.quadraticCurveTo(cx - t * 0.34, feetY - t * 0.34, cx, cloakTop);
      ctx.fill();
      ctx.strokeStyle = rgba(INK.brass, 0.65);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx - t * 0.3, feetY - t * 0.03);
      ctx.quadraticCurveTo(cx, feetY + t * 0.05, cx + t * 0.3, feetY - t * 0.03);
      ctx.stroke();

      // Hood and shadowed face.
      ctx.fillStyle = "#1d4552";
      ctx.beginPath();
      ctx.arc(cx, cloakTop + t * 0.1, t * 0.21, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#08161f";
      ctx.beginPath();
      ctx.ellipse(cx + facing * t * 0.05, cloakTop + t * 0.13, t * 0.12, t * 0.14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffd98a";
      ctx.beginPath();
      ctx.arc(cx + facing * t * 0.09, cloakTop + t * 0.11, Math.max(1.4, t * 0.035), 0, Math.PI * 2);
      ctx.fill();

      // The lantern itself, swung toward the facing side.
      var swing = Math.sin(state.time * (pl.moving ? 9 : 2.4)) * t * 0.05;
      var lx = cx + facing * t * 0.42;
      var ly = feetY - t * 0.42 + swing;
      ctx.strokeStyle = "rgba(220, 190, 140, 0.8)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx + facing * t * 0.2, feetY - t * 0.52);
      ctx.lineTo(lx, ly - t * 0.16);
      ctx.stroke();

      var flame = ctx.createRadialGradient(lx, ly, 1, lx, ly, t * 0.62);
      flame.addColorStop(0, "rgba(255, 226, 160, 0.95)");
      flame.addColorStop(0.35, "rgba(255, 184, 77, 0.55)");
      flame.addColorStop(1, "rgba(255, 150, 50, 0)");
      ctx.fillStyle = flame;
      ctx.fillRect(lx - t * 0.62, ly - t * 0.62, t * 1.24, t * 1.24);

      ctx.fillStyle = "#3a2c18";
      roundRectPath(ctx, lx - t * 0.11, ly - t * 0.17, t * 0.22, t * 0.34, 3);
      ctx.fill();
      ctx.fillStyle = "#ffe9b0";
      roundRectPath(ctx, lx - t * 0.07, ly - t * 0.12, t * 0.14, t * 0.24, 2);
      ctx.fill();
      ctx.strokeStyle = INK.brass;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(lx, ly - t * 0.19, t * 0.07, Math.PI, 0);
      ctx.stroke();
      ctx.restore();

      return { x: lx, y: ly };
    }

    function paintParticles(state) {
      var t = cam.tile;
      ctx.save();
      for (var i = 0; i < state.particles.length; i++) {
        var pt = state.particles[i];
        var p = tileToPx(pt.x - 0.5, pt.y - 0.5);
        var lifeT = clamp(pt.life / pt.maxLife, 0, 1);
        ctx.globalAlpha = lifeT;
        ctx.fillStyle = pt.color.replace("ALPHA", String(0.25 + lifeT * 0.75));
        ctx.beginPath();
        ctx.arc(p.x + t / 2, p.y + t / 2, pt.size * (0.5 + lifeT * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // --------------------------------------------------------------
    // Pass 6: darkness with the lantern cut out of it. Explored but
    // unlit tiles stay dimly readable; unexplored stone is swallowed.
    // --------------------------------------------------------------
    function paintDarkness(state, lanternPx) {
      var maze = state.maze;
      var t = cam.tile;
      shadeCtx.clearRect(0, 0, STAGE_W, STAGE_H);
      shadeCtx.globalCompositeOperation = "source-over";

      for (var y = 0; y < maze.rows; y++) {
        for (var x = 0; x < maze.cols; x++) {
          var p = tileToPx(x, y);
          var lamp = maze.light[y][x];
          var glow = maze.pulseGlow[y][x];
          var seen = maze.explored[y][x];
          var alpha;
          if (!seen) alpha = 0.94;
          else alpha = clamp(0.78 - lamp * 0.85 - glow * 0.5, 0.04, 0.8);
          shadeCtx.fillStyle = "rgba(2, 10, 16, " + alpha + ")";
          shadeCtx.fillRect(p.x - 0.5, p.y - 0.5, t + 1, t + 1);
        }
      }

      // Punch the lantern's warm pool through the sheet.
      shadeCtx.globalCompositeOperation = "destination-out";
      var flicker = 1 + Math.sin(state.time * 11) * 0.02 + Math.sin(state.time * 23.7) * 0.015;
      var radius = t * 4.1 * flicker;
      var pool = shadeCtx.createRadialGradient(lanternPx.x, lanternPx.y, t * 0.4, lanternPx.x, lanternPx.y, radius);
      pool.addColorStop(0, "rgba(0,0,0,0.92)");
      pool.addColorStop(0.45, "rgba(0,0,0,0.55)");
      pool.addColorStop(1, "rgba(0,0,0,0)");
      shadeCtx.fillStyle = pool;
      shadeCtx.fillRect(lanternPx.x - radius, lanternPx.y - radius, radius * 2, radius * 2);

      // The open gate keeps a cyan breathing hole in the dark.
      if (state.gateOpen) {
        var gp = tileToPx(maze.exit.x, maze.exit.y);
        var gr = t * 2.2;
        var gatePool = shadeCtx.createRadialGradient(gp.x + t / 2, gp.y + t / 2, 2, gp.x + t / 2, gp.y + t / 2, gr);
        gatePool.addColorStop(0, "rgba(0,0,0,0.75)");
        gatePool.addColorStop(1, "rgba(0,0,0,0)");
        shadeCtx.fillStyle = gatePool;
        shadeCtx.fillRect(gp.x + t / 2 - gr, gp.y + t / 2 - gr, gr * 2, gr * 2);
      }
      shadeCtx.globalCompositeOperation = "source-over";

      ctx.save();
      ctx.beginPath();
      ctx.rect(VIEW.x, VIEW.y, VIEW.w, VIEW.h);
      ctx.clip();
      ctx.drawImage(shade, 0, 0);

      // Warm tint inside the lantern pool, over the cut-out.
      var warm = ctx.createRadialGradient(lanternPx.x, lanternPx.y, t * 0.3, lanternPx.x, lanternPx.y, radius);
      warm.addColorStop(0, "rgba(255, 196, 110, 0.20)");
      warm.addColorStop(0.6, "rgba(255, 170, 80, 0.07)");
      warm.addColorStop(1, "rgba(255, 170, 80, 0)");
      ctx.fillStyle = warm;
      ctx.fillRect(lanternPx.x - radius, lanternPx.y - radius, radius * 2, radius * 2);

      paintPulseWaves(state);
      ctx.restore();
    }

    function paintPulseWaves(state) {
      var t = cam.tile;
      ctx.save();
      for (var i = 0; i < state.pulseWaves.length; i++) {
        var wave = state.pulseWaves[i];
        var p = tileToPx(wave.x, wave.y);
        var fade = 1 - wave.radius / wave.maxRadius;
        ctx.globalAlpha = clamp(fade, 0, 1) * 0.85;
        ctx.strokeStyle = INK.gate;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(p.x + t / 2, p.y + t / 2, wave.radius * t, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha *= 0.45;
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.arc(p.x + t / 2, p.y + t / 2, wave.radius * t * 0.96, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // --------------------------------------------------------------
    // Pass 7a: the stat strip above the play field.
    // --------------------------------------------------------------
    function statChip(x, w, label, value, valueFill) {
      roundRectPath(ctx, x, STRIP.y, w, STRIP.h, 8);
      var grad = ctx.createLinearGradient(0, STRIP.y, 0, STRIP.y + STRIP.h);
      grad.addColorStop(0, "#0e2a36");
      grad.addColorStop(1, "#081c26");
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = INK.brassDim;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      text(ctx, label, x + 14, STRIP.y + 22, "700 11px " + SANS, INK.muted);
      text(ctx, value, x + 14, STRIP.y + 52, "700 24px " + SERIF, valueFill || INK.cream);
    }

    function paintStatStrip(state) {
      var maze = state.maze;
      var level = root.LEVELS[state.levelIndex];
      var charted = root.Maze.getExplorationPercent(maze);
      var cells = [
        { label: "DEPTH", value: level.id + " / " + root.LEVELS.length, w: 104 },
        { label: "TIME", value: fmtClock(state.elapsed), w: 124 },
        { label: "STEPS", value: String(state.steps), w: 104 },
        { label: "EMBER SHARDS", value: state.collectedShards + " / " + maze.shards.length, w: 168, fill: INK.ember },
        { label: "CHARTED", value: charted + "%", w: 124, fill: INK.gate },
        { label: "REVEAL PULSE", value: state.pulsesLeft + " / " + level.pulses, w: 238, fill: INK.gate }
      ];
      var x = STRIP.x;
      for (var i = 0; i < cells.length; i++) {
        statChip(x, cells[i].w, cells[i].label, cells[i].value, cells[i].fill);
        if (cells[i].label === "EMBER SHARDS") {
          diamondPath(ctx, x + 24, STRIP.y + 44, 7, 10);
          ctx.fillStyle = INK.ember;
          ctx.fill();
          text(ctx, cells[i].value, x + 42, STRIP.y + 52, "700 24px " + SERIF, INK.ember);
        }
        if (cells[i].label === "REVEAL PULSE") {
          for (var d = 0; d < level.pulses; d++) {
            ctx.beginPath();
            ctx.arc(x + 104 + d * 26, STRIP.y + 44, 7, 0, Math.PI * 2);
            ctx.fillStyle = d < state.pulsesLeft ? INK.gate : "rgba(120, 150, 148, 0.3)";
            ctx.fill();
          }
        }
        x += cells[i].w + 8;
      }
    }

    // --------------------------------------------------------------
    // Pass 7b: parchment sidebar with the filling-in chart.
    // --------------------------------------------------------------
    function parchmentPanel(box, radius) {
      roundRectPath(ctx, box.x, box.y, box.w, box.h, radius || 10);
      var grad = ctx.createLinearGradient(box.x, box.y, box.x + box.w, box.y + box.h);
      grad.addColorStop(0, "#f0e3c6");
      grad.addColorStop(0.55, INK.parchment);
      grad.addColorStop(1, INK.parchmentShade);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = "rgba(122, 94, 52, 0.55)";
      ctx.lineWidth = 1.4;
      ctx.stroke();
      roundRectPath(ctx, box.x + 5, box.y + 5, box.w - 10, box.h - 10, (radius || 10) - 3);
      ctx.strokeStyle = "rgba(122, 94, 52, 0.28)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    function paintSidebar(state) {
      parchmentPanel(SIDE, 12);
      var level = root.LEVELS[state.levelIndex];
      var cx = SIDE.x + SIDE.w / 2;

      text(ctx, "LANTERNDEEP", cx, SIDE.y + 44, "700 27px " + SERIF, INK.parchmentInk, "center");
      text(
        ctx,
        "Depth " + level.roman + " · " + level.name,
        cx,
        SIDE.y + 72,
        "700 16px " + SERIF,
        "#0f5f5c",
        "center"
      );
      text(ctx, level.subtitle, cx, SIDE.y + 92, "italic 13px " + SERIF, INK.parchmentSoft, "center");

      paintChart(state);
      paintObjective(state);
      paintControlsCard(state);
      paintSidebarButtons(state);
    }

    function paintChart(state) {
      var maze = state.maze;
      roundRectPath(ctx, MAP_BOX.x, MAP_BOX.y, MAP_BOX.w, MAP_BOX.h, 8);
      ctx.fillStyle = "#f4ead2";
      ctx.fill();
      ctx.strokeStyle = "rgba(122, 94, 52, 0.5)";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      text(ctx, "PARCHMENT CHART", MAP_BOX.x + 14, MAP_BOX.y + 22, "700 11px " + SANS, INK.parchmentSoft);
      text(ctx, "CLICK TO ROUTE", MAP_BOX.x + MAP_BOX.w - 14, MAP_BOX.y + 22, "700 11px " + SANS, "#0f7a72", "right");

      var chart = chartGeometry(maze);
      // Faint survey grid under the ink.
      ctx.save();
      ctx.strokeStyle = "rgba(140, 112, 66, 0.16)";
      ctx.lineWidth = 1;
      for (var gx = 0; gx <= maze.cols; gx++) {
        ctx.beginPath();
        ctx.moveTo(chart.x + gx * chart.cell, chart.y);
        ctx.lineTo(chart.x + gx * chart.cell, chart.y + chart.h);
        ctx.stroke();
      }
      for (var gy = 0; gy <= maze.rows; gy++) {
        ctx.beginPath();
        ctx.moveTo(chart.x, chart.y + gy * chart.cell);
        ctx.lineTo(chart.x + chart.w, chart.y + gy * chart.cell);
        ctx.stroke();
      }
      ctx.restore();

      // Inked walls appear as the lantern charts them; open floor is
      // left as bare parchment so the route network reads at a glance.
      for (var y = 0; y < maze.rows; y++) {
        for (var x = 0; x < maze.cols; x++) {
          if (!maze.explored[y][x]) continue;
          var px = chart.x + x * chart.cell;
          var py = chart.y + y * chart.cell;
          if (maze.grid[y][x] === 1) {
            ctx.fillStyle = "#43331f";
            ctx.fillRect(px, py, chart.cell + 0.5, chart.cell + 0.5);
          } else if (maze.pulseGlow[y][x] > 0.05) {
            ctx.fillStyle = "rgba(79, 232, 216, " + maze.pulseGlow[y][x] * 0.35 + ")";
            ctx.fillRect(px, py, chart.cell + 0.5, chart.cell + 0.5);
          }
        }
      }

      // Exit seal marker once charted (always once the gate opens).
      if (maze.explored[maze.exit.y][maze.exit.x] || state.gateOpen) {
        var ex = chart.x + (maze.exit.x + 0.5) * chart.cell;
        var ey = chart.y + (maze.exit.y + 0.5) * chart.cell;
        ctx.save();
        ctx.strokeStyle = "#0b8a7e";
        ctx.lineWidth = 2;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.arc(ex, ey, chart.cell * 0.52, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = "#0b8a7e";
        ctx.beginPath();
        ctx.arc(ex, ey, Math.max(2.4, chart.cell * 0.2), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Discovered, uncollected shards as ember diamonds.
      for (var i = 0; i < maze.shards.length; i++) {
        var sh = maze.shards[i];
        if (sh.collected || !sh.discovered) continue;
        var sx = chart.x + (sh.x + 0.5) * chart.cell;
        var sy = chart.y + (sh.y + 0.5) * chart.cell;
        diamondPath(ctx, sx, sy, chart.cell * 0.3, chart.cell * 0.42);
        ctx.fillStyle = "#e07f1f";
        ctx.fill();
        ctx.strokeStyle = "#8a4d10";
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // The bearer: amber dot with a soft ring.
      var bx = chart.x + (state.player.renderX + 0.5) * chart.cell;
      var by = chart.y + (state.player.renderY + 0.5) * chart.cell;
      ctx.save();
      ctx.strokeStyle = "rgba(224, 127, 31, 0.55)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(bx, by, chart.cell * 0.62 + Math.sin(state.time * 4) * 1.4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#f59b23";
      ctx.beginPath();
      ctx.arc(bx, by, Math.max(3, chart.cell * 0.34), 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#7a4a0e";
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();

      paintCompass(MAP_BOX.x + MAP_BOX.w - 34, MAP_BOX.y + MAP_BOX.h - 40, 15);

      // Legend row.
      var ly = MAP_BOX.y + MAP_BOX.h - 14;
      var lx = MAP_BOX.x + 14;
      ctx.fillStyle = "#f59b23";
      ctx.beginPath();
      ctx.arc(lx + 4, ly - 4, 4, 0, Math.PI * 2);
      ctx.fill();
      text(ctx, "You", lx + 14, ly, "12px " + SANS, INK.parchmentInk);
      diamondPath(ctx, lx + 62, ly - 4, 4.5, 6.5);
      ctx.fillStyle = "#e07f1f";
      ctx.fill();
      text(ctx, "Shard", lx + 72, ly, "12px " + SANS, INK.parchmentInk);
      ctx.fillStyle = "#0b8a7e";
      ctx.beginPath();
      ctx.arc(lx + 122, ly - 4, 4, 0, Math.PI * 2);
      ctx.fill();
      text(ctx, "Exit Seal", lx + 132, ly, "12px " + SANS, INK.parchmentInk);
    }

    function paintCompass(cx, cy, r) {
      ctx.save();
      ctx.strokeStyle = "rgba(109, 88, 54, 0.7)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      for (var i = 0; i < 4; i++) {
        var ang = (i * Math.PI) / 2 - Math.PI / 2;
        var tipX = cx + Math.cos(ang) * r;
        var tipY = cy + Math.sin(ang) * r;
        var side = ang + Math.PI / 2;
        ctx.fillStyle = i === 0 ? "#0f7a72" : "rgba(109, 88, 54, 0.75)";
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(cx + Math.cos(side) * r * 0.22, cy + Math.sin(side) * r * 0.22);
        ctx.lineTo(cx - Math.cos(side) * r * 0.22, cy - Math.sin(side) * r * 0.22);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    function paintObjective(state) {
      var maze = state.maze;
      roundRectPath(ctx, GOAL_BOX.x, GOAL_BOX.y, GOAL_BOX.w, GOAL_BOX.h, 8);
      ctx.fillStyle = "rgba(255, 250, 236, 0.55)";
      ctx.fill();
      ctx.strokeStyle = "rgba(122, 94, 52, 0.4)";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      text(ctx, "EXPEDITION OBJECTIVE", GOAL_BOX.x + 14, GOAL_BOX.y + 24, "700 11px " + SANS, INK.parchmentSoft);

      var remaining = maze.shards.length - state.collectedShards;
      var badge = state.gateOpen ? "GATE OPEN" : "GATE SEALED";
      ctx.font = "700 10px " + SANS;
      var badgeW = ctx.measureText(badge).width + 18;
      roundRectPath(ctx, GOAL_BOX.x + GOAL_BOX.w - badgeW - 12, GOAL_BOX.y + 10, badgeW, 20, 10);
      ctx.fillStyle = state.gateOpen ? "#0b8a7e" : "#e4cf9f";
      ctx.fill();
      text(
        ctx,
        badge,
        GOAL_BOX.x + GOAL_BOX.w - badgeW / 2 - 12,
        GOAL_BOX.y + 24,
        "700 10px " + SANS,
        state.gateOpen ? "#eafffa" : "#7a5a24",
        "center"
      );

      var message = state.gateOpen
        ? "The Cyan Exit Gate stands open. Follow the beacon and step through the portal."
        : "Search dead ends for " + remaining + " more Ember Shard" + (remaining === 1 ? "" : "s") +
          " to unseal the Cyan Exit Gate.";
      ctx.font = "14px " + SERIF;
      var lines = wrapLines(ctx, message, GOAL_BOX.w - 28);
      for (var i = 0; i < lines.length; i++) {
        text(ctx, lines[i], GOAL_BOX.x + 14, GOAL_BOX.y + 50 + i * 19, "14px " + SERIF, INK.parchmentInk);
      }

      // Shard pips + progress bar.
      var pipY = GOAL_BOX.y + GOAL_BOX.h - 46;
      var pipGap = 34;
      var pipStart = GOAL_BOX.x + GOAL_BOX.w / 2 - ((maze.shards.length - 1) * pipGap) / 2;
      for (var s = 0; s < maze.shards.length; s++) {
        var lit = s < state.collectedShards;
        diamondPath(ctx, pipStart + s * pipGap, pipY, 8, 12);
        if (lit) {
          ctx.save();
          ctx.shadowColor = INK.ember;
          ctx.shadowBlur = 10;
          ctx.fillStyle = INK.ember;
          ctx.fill();
          ctx.restore();
        } else {
          ctx.strokeStyle = "rgba(109, 88, 54, 0.6)";
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }
      }
      var barX = GOAL_BOX.x + 14;
      var barW = GOAL_BOX.w - 28;
      roundRectPath(ctx, barX, GOAL_BOX.y + GOAL_BOX.h - 22, barW, 7, 3.5);
      ctx.fillStyle = "rgba(122, 94, 52, 0.25)";
      ctx.fill();
      var frac = maze.shards.length ? state.collectedShards / maze.shards.length : 0;
      if (frac > 0) {
        roundRectPath(ctx, barX, GOAL_BOX.y + GOAL_BOX.h - 22, Math.max(7, barW * frac), 7, 3.5);
        ctx.fillStyle = state.gateOpen ? "#0b8a7e" : "#e07f1f";
        ctx.fill();
      }
    }

    function paintControlsCard(state) {
      roundRectPath(ctx, KEYS_BOX.x, KEYS_BOX.y, KEYS_BOX.w, KEYS_BOX.h, 8);
      ctx.fillStyle = "rgba(255, 250, 236, 0.55)";
      ctx.fill();
      ctx.strokeStyle = "rgba(122, 94, 52, 0.4)";
      ctx.lineWidth = 1.2;
      ctx.stroke();
      text(ctx, "NAVIGATOR CONTROLS", KEYS_BOX.x + 14, KEYS_BOX.y + 24, "700 11px " + SANS, INK.parchmentSoft);

      var rows = [
        ["WASD / Arrows", "Walk corridors"],
        ["Mouse Click", "Auto-pathfind"],
        ["Space", "Reveal Pulse (pierce walls)"],
        ["R / M", "Restart depth / Mute"]
      ];
      for (var i = 0; i < rows.length; i++) {
        var ry = KEYS_BOX.y + 40 + i * 27;
        roundRectPath(ctx, KEYS_BOX.x + 14, ry - 15, 104, 21, 5);
        ctx.fillStyle = "#efe2c4";
        ctx.fill();
        ctx.strokeStyle = "rgba(122, 94, 52, 0.45)";
        ctx.lineWidth = 1;
        ctx.stroke();
        text(ctx, rows[i][0], KEYS_BOX.x + 66, ry, "700 11.5px " + SANS, INK.parchmentInk, "center");
        text(ctx, rows[i][1], KEYS_BOX.x + 128, ry, "13px " + SERIF, INK.parchmentInk);
      }
    }

    function sidebarButton(box, label, hovered, primary) {
      roundRectPath(ctx, box.x, box.y, box.w, box.h, 8);
      var grad = ctx.createLinearGradient(0, box.y, 0, box.y + box.h);
      if (primary) {
        grad.addColorStop(0, hovered ? "#12857c" : "#0d6e66");
        grad.addColorStop(1, hovered ? "#0a5a54" : "#08423e");
      } else {
        grad.addColorStop(0, hovered ? "#f6ecd2" : "#ecdcba");
        grad.addColorStop(1, hovered ? "#e9d6ab" : "#ddc491");
      }
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = primary ? INK.gate : "rgba(122, 94, 52, 0.6)";
      ctx.lineWidth = hovered ? 2 : 1.3;
      ctx.stroke();
      text(
        ctx,
        label,
        box.x + box.w / 2,
        box.y + box.h / 2 + 6,
        "700 15px " + SANS,
        primary ? "#eafffa" : INK.parchmentInk,
        "center"
      );
    }

    function paintSidebarButtons(state) {
      sidebarButton(BUTTONS.pulse, "PULSE (" + state.pulsesLeft + ")", state.hoverButton === "pulse", true);
      sidebarButton(BUTTONS.restart, "R", state.hoverButton === "restart", false);
      var muted = root.Audio && typeof root.Audio.isMuted === "function" ? root.Audio.isMuted() : false;
      sidebarButton(BUTTONS.mute, muted ? "MUTED" : "SFX", state.hoverButton === "mute", false);
    }

    // --------------------------------------------------------------
    // Pass 7c: transient banner across the top of the play field.
    // --------------------------------------------------------------
    function paintBanner(state) {
      if (state.bannerTimer <= 0 || !state.bannerText) return;
      var fadeIn = clamp((state.bannerDuration - state.bannerTimer) / 0.35, 0, 1);
      var fadeOut = clamp(state.bannerTimer / 0.6, 0, 1);
      var alpha = Math.min(fadeIn, fadeOut);
      var w = 640;
      var h = 74;
      var x = VIEW.x + (VIEW.w - w) / 2;
      var y = VIEW.y + 18 - (1 - fadeIn) * 10;

      ctx.save();
      ctx.globalAlpha = alpha;
      roundRectPath(ctx, x, y, w, h, 10);
      ctx.fillStyle = "rgba(6, 24, 33, 0.88)";
      ctx.fill();
      ctx.strokeStyle = INK.brassDim;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      text(ctx, state.bannerText, x + w / 2, y + 32, "700 19px " + SERIF, INK.cream, "center");
      if (state.bannerSubtext) {
        text(ctx, state.bannerSubtext, x + w / 2, y + 56, "italic 13.5px " + SERIF, INK.muted, "center");
      }
      ctx.restore();
    }

    // --------------------------------------------------------------
    // Pass 7d: title / level-clear / victory modals.
    // --------------------------------------------------------------
    function dimStage(alpha) {
      ctx.fillStyle = "rgba(2, 10, 16, " + alpha + ")";
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    }

    function modalCard(w, h) {
      var box = { x: STAGE_W / 2 - w / 2, y: STAGE_H / 2 - h / 2, w: w, h: h };
      ctx.save();
      ctx.shadowColor = "rgba(0, 0, 0, 0.65)";
      ctx.shadowBlur = 42;
      ctx.shadowOffsetY = 14;
      parchmentPanel(box, 14);
      ctx.restore();
      return box;
    }

    function bigButton(box, label, hovered, primary) {
      roundRectPath(ctx, box.x, box.y, box.w, box.h, 9);
      var grad = ctx.createLinearGradient(0, box.y, 0, box.y + box.h);
      if (primary) {
        grad.addColorStop(0, hovered ? "#14948a" : "#0e7a72");
        grad.addColorStop(1, hovered ? "#0a5f58" : "#07463f");
      } else {
        grad.addColorStop(0, hovered ? "#f8efD6" : "#efe0bd");
        grad.addColorStop(1, hovered ? "#ecd9ac" : "#e0c892");
      }
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = primary ? INK.gate : "rgba(122, 94, 52, 0.65)";
      ctx.lineWidth = hovered ? 2.4 : 1.6;
      ctx.stroke();
      text(
        ctx,
        label,
        box.x + box.w / 2,
        box.y + box.h / 2 + 7,
        "700 17px " + SERIF,
        primary ? "#eafffa" : INK.parchmentInk,
        "center"
      );
    }

    function featureTile(x, y, w, title, blurb, iconKind) {
      roundRectPath(ctx, x, y, w, 108, 10);
      var grad = ctx.createLinearGradient(0, y, 0, y + 108);
      grad.addColorStop(0, "#10303d");
      grad.addColorStop(1, "#081e29");
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = INK.brassDim;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      var cx = x + w / 2;
      var cy = y + 34;
      ctx.save();
      if (iconKind === "shard") {
        diamondPath(ctx, cx, cy, 11, 17);
        ctx.fillStyle = INK.ember;
        ctx.shadowColor = INK.ember;
        ctx.shadowBlur = 14;
        ctx.fill();
      } else if (iconKind === "pulse") {
        ctx.strokeStyle = INK.gate;
        ctx.lineWidth = 2.4;
        [16, 10].forEach(function (r) {
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.stroke();
        });
        ctx.fillStyle = INK.gate;
        ctx.beginPath();
        ctx.arc(cx, cy, 3.4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.strokeStyle = INK.gate;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(cx - 13, cy + 16);
        ctx.lineTo(cx - 13, cy - 2);
        ctx.quadraticCurveTo(cx - 13, cy - 17, cx, cy - 17);
        ctx.quadraticCurveTo(cx + 13, cy - 17, cx + 13, cy - 2);
        ctx.lineTo(cx + 13, cy + 16);
        ctx.stroke();
      }
      ctx.restore();

      text(ctx, title, cx, y + 74, "700 15.5px " + SERIF, INK.cream, "center");
      text(ctx, blurb, cx, y + 94, "12px " + SANS, INK.muted, "center");
    }

    function paintTitle(state) {
      dimStage(0.62);
      var card = modalCard(660, 520);
      var cx = STAGE_W / 2;
      paintCompass(cx, card.y + 58, 21);
      text(ctx, "LANTERNDEEP", cx, card.y + 128, "700 47px " + SERIF, INK.parchmentInk, "center");
      text(ctx, "The Sunken Maze", cx, card.y + 160, "italic 700 21px " + SERIF, "#0f6e66", "center");

      ctx.strokeStyle = "rgba(122, 94, 52, 0.45)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(card.x + 70, card.y + 182);
      ctx.lineTo(card.x + card.w - 70, card.y + 182);
      ctx.stroke();

      text(
        ctx,
        "Descend as a Lantern Night-Walker across five drowned stone labyrinths.",
        cx,
        card.y + 214,
        "15.5px " + SERIF,
        INK.parchmentInk,
        "center"
      );
      text(
        ctx,
        "Recover every Ember Shard hidden in dead ends to unseal the Cyan Exit Gate.",
        cx,
        card.y + 238,
        "15.5px " + SERIF,
        INK.parchmentInk,
        "center"
      );

      var tileW = 184;
      var tileY = card.y + 262;
      featureTile(card.x + 42, tileY, tileW, "Ember Shards", "Hidden in dead ends", "shard");
      featureTile(card.x + 238, tileY, tileW, "Reveal Pulse", "Space pierces stone", "pulse");
      featureTile(card.x + 434, tileY, tileW, "Cyan Exit Gate", "Unseals when all lit", "gate");

      text(
        ctx,
        "WASD / Arrows: Move   ·   Click: Auto-Path   ·   Space: Reveal Pulse   ·   R: Restart   ·   M: Mute",
        cx,
        card.y + 402,
        "700 13px " + SANS,
        INK.parchmentSoft,
        "center"
      );
      bigButton(BUTTONS.startAction, "DESCEND INTO THE MAZE", state.hoverButton === "startAction", true);
    }

    function statRow(cx, y, label, value) {
      text(ctx, label, cx - 16, y, "14px " + SANS, INK.parchmentSoft, "right");
      text(ctx, value, cx + 16, y, "700 17px " + SERIF, INK.parchmentInk, "left");
    }

    function paintLevelClear(state) {
      dimStage(0.55);
      var card = modalCard(560, 430);
      var cx = STAGE_W / 2;
      var level = root.LEVELS[state.levelIndex];
      var next = root.LEVELS[state.levelIndex + 1];

      paintCompass(cx, card.y + 52, 18);
      text(ctx, "DEPTH " + level.roman + " CHARTED", cx, card.y + 112, "700 32px " + SERIF, INK.parchmentInk, "center");
      text(
        ctx,
        "The gate sighs shut behind you. The water below is darker still.",
        cx,
        card.y + 140,
        "italic 14.5px " + SERIF,
        INK.parchmentSoft,
        "center"
      );

      var charted = root.Maze.getExplorationPercent(state.maze);
      statRow(cx, card.y + 188, "Time", fmtClock(state.elapsed));
      statRow(cx, card.y + 220, "Steps", String(state.steps));
      statRow(cx, card.y + 252, "Ember Shards", state.collectedShards + " / " + state.maze.shards.length);
      statRow(cx, card.y + 284, "Charted", charted + "%");

      if (next) {
        text(
          ctx,
          "Next: Depth " + next.roman + " · " + next.name,
          cx,
          card.y + 326,
          "700 15px " + SERIF,
          "#0f6e66",
          "center"
        );
      }
      bigButton(BUTTONS.modalPrimary, "DESCEND DEEPER", state.hoverButton === "modalPrimary", true);
      bigButton(BUTTONS.modalSecondary, "REPLAY DEPTH", state.hoverButton === "modalSecondary", false);
    }

    function paintVictory(state) {
      dimStage(0.58);
      var card = modalCard(600, 470);
      var cx = STAGE_W / 2;
      var camp = state.campaign;

      // A ring of lit shards crowns the card.
      for (var i = 0; i < 7; i++) {
        var sx = cx + (i - 3) * 44;
        var sy = card.y + 54 + Math.abs(i - 3) * 5;
        ctx.save();
        diamondPath(ctx, sx, sy, 9, 14);
        ctx.fillStyle = INK.ember;
        ctx.shadowColor = INK.ember;
        ctx.shadowBlur = 13;
        ctx.fill();
        ctx.restore();
      }

      text(ctx, "THE BELLTOWER VAULT", cx, card.y + 122, "700 34px " + SERIF, INK.parchmentInk, "center");
      text(ctx, "You surface with every ember lit.", cx, card.y + 152, "italic 700 17px " + SERIF, "#0f6e66", "center");
      text(
        ctx,
        "Five drowned labyrinths charted, and the lantern still burning.",
        cx,
        card.y + 180,
        "14.5px " + SERIF,
        INK.parchmentSoft,
        "center"
      );

      statRow(cx, card.y + 228, "Total Time", fmtClock(camp.totalTime));
      statRow(cx, card.y + 260, "Total Steps", String(camp.totalSteps));
      statRow(cx, card.y + 292, "Ember Shards", String(camp.totalShards));
      statRow(cx, card.y + 324, "Average Charted", Math.round(camp.totalExploration / root.LEVELS.length) + "%");

      bigButton(BUTTONS.modalPrimary, "NEW EXPEDITION", state.hoverButton === "modalPrimary", true);
      bigButton(BUTTONS.modalSecondary, "TITLE SCREEN", state.hoverButton === "modalSecondary", false);
    }

    // --------------------------------------------------------------
    // Frame assembly.
    // --------------------------------------------------------------
    function render(state, dt) {
      if (!state.maze) return;
      fitCamera(state.maze);

      paintBackdrop(state);
      ctx.save();
      ctx.beginPath();
      ctx.rect(VIEW.x, VIEW.y, VIEW.w, VIEW.h);
      ctx.clip();
      paintFloors(state);
      paintGate(state);
      paintWalls(state);
      paintShards(state);
      paintRoute(state);
      paintRipples(state);
      var lanternPx = paintBearer(state);
      paintParticles(state);
      ctx.restore();

      paintDarkness(state, lanternPx);
      paintStatStrip(state);
      paintSidebar(state);
      paintBanner(state);

      if (state.mode === "TITLE") paintTitle(state);
      else if (state.mode === "LEVEL_CLEAR") paintLevelClear(state);
      else if (state.mode === "VICTORY") paintVictory(state);
    }

    return {
      LAYOUT: LAYOUT,
      render: render,
      resetCamera: resetCamera,
      screenToTile: screenToTile
    };
  }

  root.Renderer = { create: createRenderer };
})(window);
