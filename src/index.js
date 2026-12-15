// Node entry point: registers the jsdom sanitizer, then re-exports the API.
import './sanitize-node.js';

export { render, createMarkdown, makeSanitizer, setDefaultSanitizer, PURIFY_CONFIG } from './render.js';
export { lint } from './lint.js';
export { fmt } from './fmt.js';
export { scan } from './scan.js';
export { fileThemeResolver, readThemeFile } from './themes-node.js';
export { validateTheme, compileThemeCss, resolveThemeRef } from './themes.js';
