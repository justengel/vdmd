// Node-only: DOMPurify backed by jsdom, registered as the default sanitizer.
import { JSDOM } from 'jsdom';
import createDOMPurify from 'dompurify';
import { makeSanitizer, setDefaultSanitizer } from './render.js';

const { window } = new JSDOM('');
export const purify = createDOMPurify(window);
export const nodeSanitize = makeSanitizer(purify);
setDefaultSanitizer(nodeSanitize);
