// shots/ (git-ignored) holds local screenshot copies of the repo; their tests
// are not part of this project's suite.
import { defineConfig, configDefaults } from 'vitest/config';

export default defineConfig({
  test: {
    exclude: [...configDefaults.exclude, 'shots/**'],
  },
});
