import { test, expect } from 'bun:test';
import { readFileSync } from 'fs';

// moves.html loads the same cutscene pages and sounds as the game; if its cache version lags, it shows stale clips
test('moves.html uses the same cutscene version as the game', () => {
  const game = readFileSync('index.html', 'utf8').match(/const CUT_V = '(\d+)'/)?.[1];
  const moves = readFileSync('moves.html', 'utf8').match(/const V = '(\d+)'/)?.[1];
  expect(game).toBeTruthy();
  expect(moves).toBe(game);
});
