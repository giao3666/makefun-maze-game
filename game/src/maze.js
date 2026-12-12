(function (global) {
  "use strict";

  var Lanterndeep = (global.Lanterndeep = global.Lanterndeep || {});

  var LEVELS = [
    {
      id: 1,
      roman: "I",
      name: "Tidegate Vestibule",
      subtitle: "Shallow Flooded Halls",
      cols: 13,
      rows: 11,
      shards: 3,
      pulses: 4,
      seed: 104729
    },
    {
      id: 2,
      roman: "II",
      name: "Barnacle Cloister",
      subtitle: "Drowned Abbey Walkways",
      cols: 17,
      rows: 13,
      shards: 4,
      pulses: 3,
      seed: 224737
    },
    {
      id: 3,
      roman: "III",
      name: "Sunken Scriptorium",
      subtitle: "Vault of Sea-Charts",
      cols: 21,
      rows: 15,
      shards: 5,
      pulses: 3,
      seed: 350377
    },
    {
      id: 4,
      roman: "IV",
      name: "Abyssal Aqueduct",
      subtitle: "Deep Cistern Channels",
      cols: 25,
      rows: 17,
      shards: 6,
      pulses: 2,
      seed: 479909
    },
    {
      id: 5,
      roman: "V",
      name: "Belltower Vault",
      subtitle: "Heart of the Lanterndeep",
      cols: 29,
      rows: 19,
      shards: 8,
      pulses: 2,
      seed: 611953
    }
  ];

  var DIRS = [
    { dx: 0, dy: -1 },
    { dx: 1, dy: 0 },
    { dx: 0, dy: 1 },
    { dx: -1, dy: 0 }
  ];

  function create2D(rows, cols, fillValue) {
    var grid = new Array(rows);
    for (var y = 0; y < rows; y++) {
      grid[y] = new Array(cols);
      for (var x = 0; x < cols; x++) {
        grid[y][x] = fillValue;
      }
    }
    return grid;
  }

  function inBounds(x, y, cols, rows) {
    return x >= 0 && y >= 0 && x < cols && y < rows;
  }

  function computeDistances(grid, cols, rows, sx, sy) {
    var dist = create2D(rows, cols, -1);
    var queue = [{ x: sx, y: sy }];
    var head = 0;
    dist[sy][sx] = 0;

    while (head < queue.length) {
      var cur = queue[head++];
      var nextDist = dist[cur.y][cur.x] + 1;
      for (var i = 0; i < 4; i++) {
        var nx = cur.x + DIRS[i].dx;
        var ny = cur.y + DIRS[i].dy;
        if (inBounds(nx, ny, cols, rows) && grid[ny][nx] === 0 && dist[ny][nx] === -1) {
          dist[ny][nx] = nextDist;
          queue.push({ x: nx, y: ny });
        }
      }
    }
    return dist;
  }

  function countOpenNeighbors(grid, cols, rows, x, y) {
    var count = 0;
    for (var i = 0; i < 4; i++) {
      var nx = x + DIRS[i].dx;
      var ny = y + DIRS[i].dy;
      if (inBounds(nx, ny, cols, rows) && grid[ny][nx] === 0) {
        count++;
      }
    }
    return count;
  }

  function carveMaze(cols, rows, rng) {
    var grid = create2D(rows, cols, 1);
    var startX = 1;
    var startY = 1;
    grid[startY][startX] = 0;

    var stack = [{ x: startX, y: startY, lastDir: -1 }];

    while (stack.length > 0) {
      var top = stack[stack.length - 1];
      var candidates = [];

      for (var d = 0; d < 4; d++) {
        var nx = top.x + DIRS[d].dx * 2;
        var ny = top.y + DIRS[d].dy * 2;
        if (nx > 0 && ny > 0 && nx < cols - 1 && ny < rows - 1 && grid[ny][nx] === 1) {
          candidates.push({ dir: d, nx: nx, ny: ny });
        }
      }

      if (candidates.length === 0) {
        stack.pop();
        continue;
      }

      var chosen = null;
      if (top.lastDir !== -1 && rng.chance(0.28)) {
        for (var c = 0; c < candidates.length; c++) {
          if (candidates[c].dir === top.lastDir) {
            chosen = candidates[c];
            break;
          }
        }
      }
      if (!chosen) {
        chosen = rng.pick(candidates);
      }

      var midX = top.x + DIRS[chosen.dir].dx;
      var midY = top.y + DIRS[chosen.dir].dy;
      grid[midY][midX] = 0;
      grid[chosen.ny][chosen.nx] = 0;

      stack.push({ x: chosen.nx, y: chosen.ny, lastDir: chosen.dir });
    }

    return grid;
  }

  function selectShardsFarthestFirst(deadEnds, count, start, exit, rng) {
    var pool = deadEnds.slice();
    var chosen = [];
    var anchors = [start, exit];

    while (chosen.length < count && pool.length > 0) {
      var bestIdx = 0;
      var bestScore = -1;

      for (var i = 0; i < pool.length; i++) {
        var cand = pool[i];
        var minSq = Infinity;
        for (var a = 0; a < anchors.length; a++) {
          var dx = cand.x - anchors[a].x;
          var dy = cand.y - anchors[a].y;
          var sq = dx * dx + dy * dy;
          if (sq < minSq) minSq = sq;
        }
        var score = minSq + rng.range(0, 1.8);
        if (score > bestScore) {
          bestScore = score;
          bestIdx = i;
        }
      }

      var picked = pool.splice(bestIdx, 1)[0];
      chosen.push(picked);
      anchors.push(picked);
    }

    return chosen;
  }

  function generate(levelConfig, attemptOffset) {
    var offset = attemptOffset || 0;
    var cols = levelConfig.cols;
    var rows = levelConfig.rows;
    var bestMaze = null;

    for (var tries = 0; tries < 24; tries++) {
      var rng = Lanterndeep.createRNG(levelConfig.seed + offset * 7919 + tries * 1013);
      var grid = carveMaze(cols, rows, rng);
      var start = { x: 1, y: 1 };
      var distFromStart = computeDistances(grid, cols, rows, start.x, start.y);

      var maxDist = -1;
      var allFloors = [];
      var allDeadEnds = [];

      for (var y = 1; y < rows - 1; y++) {
        for (var x = 1; x < cols - 1; x++) {
          if (grid[y][x] !== 0) continue;
          allFloors.push({ x: x, y: y, dist: distFromStart[y][x] });
          if (distFromStart[y][x] > maxDist) {
            maxDist = distFromStart[y][x];
          }
          if (!(x === start.x && y === start.y) && countOpenNeighbors(grid, cols, rows, x, y) === 1) {
            allDeadEnds.push({ x: x, y: y, dist: distFromStart[y][x] });
          }
        }
      }

      // Pick Exit: farthest dead end within 85% of maxDist, else farthest floor cell
      var exit = null;
      var bestExitDist = -1;
      for (var i = 0; i < allDeadEnds.length; i++) {
        var de = allDeadEnds[i];
        if (de.dist >= maxDist * 0.85 && de.dist > bestExitDist) {
          bestExitDist = de.dist;
          exit = { x: de.x, y: de.y };
        }
      }
      if (!exit) {
        for (var f = 0; f < allFloors.length; f++) {
          var fl = allFloors[f];
          if (!(fl.x === start.x && fl.y === start.y) && fl.dist > bestExitDist) {
            bestExitDist = fl.dist;
            exit = { x: fl.x, y: fl.y };
          }
        }
      }

      // Exclude exit from shard dead ends
      var shardDeadEnds = [];
      for (var j = 0; j < allDeadEnds.length; j++) {
        if (!(allDeadEnds[j].x === exit.x && allDeadEnds[j].y === exit.y)) {
          shardDeadEnds.push(allDeadEnds[j]);
        }
      }

      // Ensure every shard rests in a genuine dead end
      if (shardDeadEnds.length < levelConfig.shards && tries < 23) {
        continue;
      }

      var chosenShards = selectShardsFarthestFirst(
        shardDeadEnds,
        levelConfig.shards,
        start,
        exit,
        rng
      );

      // Fallback only if exceptionally small
      if (chosenShards.length < levelConfig.shards) {
        var extras = allFloors.filter(function (cell) {
          if (cell.x === start.x && cell.y === start.y) return false;
          if (cell.x === exit.x && cell.y === exit.y) return false;
          for (var s = 0; s < chosenShards.length; s++) {
            if (chosenShards[s].x === cell.x && chosenShards[s].y === cell.y) return false;
          }
          return true;
        });
        extras.sort(function (a, b) { return b.dist - a.dist; });
        while (chosenShards.length < levelConfig.shards && extras.length > 0) {
          chosenShards.push(extras.shift());
        }
      }

      // Deterministic visual decor metadata per tile
      var decor = create2D(rows, cols, null);
      for (var dy = 0; dy < rows; dy++) {
        for (var dx = 0; dx < cols; dx++) {
          decor[dy][dx] = {
            tone: rng.range(-1, 1),
            moss: rng.chance(0.32) ? rng.range(0.35, 1.0) : 0,
            mossCorner: rng.int(0, 3),
            puddle: grid[dy][dx] === 0 && rng.chance(0.24),
            puddlePhase: rng.range(0, Math.PI * 2),
            crack: rng.chance(0.22),
            rune: grid[dy][dx] === 1 && rng.chance(0.08),
            brickOffset: rng.chance(0.5) ? 0.5 : 0.25
          };
        }
      }

      var shards = chosenShards.map(function (pt, idx) {
        return {
          id: idx,
          x: pt.x,
          y: pt.y,
          collected: false,
          discovered: false,
          phase: rng.range(0, Math.PI * 2)
        };
      });

      var explored = create2D(rows, cols, false);
      var light = create2D(rows, cols, 0);
      var pulseGlow = create2D(rows, cols, 0);

      bestMaze = {
        level: levelConfig,
        cols: cols,
        rows: rows,
        grid: grid,
        decor: decor,
        start: start,
        exit: exit,
        shards: shards,
        explored: explored,
        light: light,
        pulseGlow: pulseGlow,
        totalFloorCells: allFloors.length,
        exploredFloorCells: 0
      };
      break;
    }

    return bestMaze;
  }

  // Bresenham tile line-of-sight: walls block tiles behind them, while target wall itself remains visible
  function hasLineOfSight(maze, x0, y0, x1, y1) {
    var dx = Math.abs(x1 - x0);
    var dy = Math.abs(y1 - y0);
    var sx = x0 < x1 ? 1 : -1;
    var sy = y0 < y1 ? 1 : -1;
    var err = dx - dy;

    var cx = x0;
    var cy = y0;

    while (!(cx === x1 && cy === y1)) {
      if (!(cx === x0 && cy === y0) && maze.grid[cy][cx] === 1) {
        return false;
      }
      var e2 = err * 2;
      if (e2 > -dy) {
        err -= dy;
        cx += sx;
      }
      if (e2 < dx) {
        err += dx;
        cy += sy;
      }
    }
    return true;
  }

  function updateVisibility(maze, px, py, radius) {
    var cols = maze.cols;
    var rows = maze.rows;
    var rCeil = Math.ceil(radius) + 1;
    var cx = Math.round(px);
    var cy = Math.round(py);

    var minY = Math.max(0, cy - rCeil);
    var maxY = Math.min(rows - 1, cy + rCeil);
    var minX = Math.max(0, cx - rCeil);
    var maxX = Math.min(cols - 1, cx + rCeil);

    for (var y = 0; y < rows; y++) {
      for (var x = 0; x < cols; x++) {
        maze.light[y][x] *= 0.72;
        if (maze.light[y][x] < 0.01) maze.light[y][x] = 0;
      }
    }

    for (var ty = minY; ty <= maxY; ty++) {
      for (var tx = minX; tx <= maxX; tx++) {
        var dist = Math.hypot(tx - px, ty - py);
        if (dist > radius) continue;

        if (hasLineOfSight(maze, cx, cy, tx, ty)) {
          var strength = Math.max(0, 1 - dist / (radius + 0.35));
          strength = Math.pow(strength, 0.78);
          if (strength > maze.light[ty][tx]) {
            maze.light[ty][tx] = strength;
          }

          if (!maze.explored[ty][tx]) {
            maze.explored[ty][tx] = true;
            if (maze.grid[ty][tx] === 0) {
              maze.exploredFloorCells++;
            }
          }
        }
      }
    }

    // Mark any shards inside explored tiles as discovered
    for (var i = 0; i < maze.shards.length; i++) {
      var sh = maze.shards[i];
      if (!sh.discovered && maze.explored[sh.y][sh.x]) {
        sh.discovered = true;
      }
    }
  }

  function revealCircle(maze, cx, cy, radius, glowStrength) {
    var cols = maze.cols;
    var rows = maze.rows;
    var rCeil = Math.ceil(radius);

    var minY = Math.max(0, Math.floor(cy) - rCeil);
    var maxY = Math.min(rows - 1, Math.ceil(cy) + rCeil);
    var minX = Math.max(0, Math.floor(cx) - rCeil);
    var maxX = Math.min(cols - 1, Math.ceil(cx) + rCeil);

    for (var ty = minY; ty <= maxY; ty++) {
      for (var tx = minX; tx <= maxX; tx++) {
        var d = Math.hypot(tx - cx, ty - cy);
        if (d <= radius) {
          if (!maze.explored[ty][tx]) {
            maze.explored[ty][tx] = true;
            if (maze.grid[ty][tx] === 0) {
              maze.exploredFloorCells++;
            }
          }
          var falloff = Math.max(0.25, 1 - d / (radius + 1.2));
          var val = glowStrength * falloff;
          if (val > maze.pulseGlow[ty][tx]) {
            maze.pulseGlow[ty][tx] = val;
          }
        }
      }
    }

    for (var i = 0; i < maze.shards.length; i++) {
      var sh = maze.shards[i];
      if (!sh.discovered && maze.explored[sh.y][sh.x]) {
        sh.discovered = true;
      }
    }
  }

  function findPath(maze, sx, sy, tx, ty, exploredOnly) {
    var cols = maze.cols;
    var rows = maze.rows;

    if (!inBounds(tx, ty, cols, rows)) return [];
    if (sx === tx && sy === ty) return [];

    // If user clicked a wall or unexplored cell, snap to best reachable explored tile
    var goalX = tx;
    var goalY = ty;

    if (maze.grid[goalY][goalX] !== 0 || (exploredOnly && !maze.explored[goalY][goalX])) {
      var bestDist = Infinity;
      var found = false;
      for (var y = 1; y < rows - 1; y++) {
        for (var x = 1; x < cols - 1; x++) {
          if (maze.grid[y][x] !== 0) continue;
          if (exploredOnly && !maze.explored[y][x]) continue;
          var d = Math.hypot(x - tx, y - ty);
          if (d < bestDist) {
            bestDist = d;
            goalX = x;
            goalY = y;
            found = true;
          }
        }
      }
      if (!found || (goalX === sx && goalY === sy)) return [];
    }

    var visited = create2D(rows, cols, false);
    var parent = create2D(rows, cols, null);
    var queue = [{ x: sx, y: sy }];
    var head = 0;
    visited[sy][sx] = true;

    var reached = false;
    while (head < queue.length) {
      var cur = queue[head++];
      if (cur.x === goalX && cur.y === goalY) {
        reached = true;
        break;
      }

      for (var i = 0; i < 4; i++) {
        var nx = cur.x + DIRS[i].dx;
        var ny = cur.y + DIRS[i].dy;
        if (!inBounds(nx, ny, cols, rows)) continue;
        if (visited[ny][nx] || maze.grid[ny][nx] !== 0) continue;
        if (exploredOnly && !maze.explored[ny][nx]) continue;

        visited[ny][nx] = true;
        parent[ny][nx] = cur;
        queue.push({ x: nx, y: ny });
      }
    }

    if (!reached) return [];

    var path = [];
    var node = { x: goalX, y: goalY };
    while (node && !(node.x === sx && node.y === sy)) {
      path.push({ x: node.x, y: node.y });
      node = parent[node.y][node.x];
    }
    path.reverse();
    return path;
  }

  function getExplorationPercent(maze) {
    if (!maze || maze.totalFloorCells <= 0) return 0;
    return Math.min(100, Math.round((maze.exploredFloorCells / maze.totalFloorCells) * 100));
  }

  Lanterndeep.LEVELS = LEVELS;
  Lanterndeep.Maze = {
    generate: generate,
    updateVisibility: updateVisibility,
    revealCircle: revealCircle,
    findPath: findPath,
    getExplorationPercent: getExplorationPercent
  };
})(window);
