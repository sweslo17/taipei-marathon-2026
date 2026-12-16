// Where things live: the folders of the article tools and the public addresses of the published pages.
// No imports from the model or the data, so the build and the pure modules can use it.
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const TOOLS_DIR = path.dirname(fileURLToPath(import.meta.url));
export const ARTICLES_DIR = path.resolve(TOOLS_DIR, '..');
export const ROOT = path.resolve(ARTICLES_DIR, '..');
export const IMAGES_DIR = path.join(ARTICLES_DIR, 'images');
export const PASTE_DIR = path.join(ARTICLES_DIR, 'paste');
export const TABLES_SRC_DIR = path.join(ARTICLES_DIR, 'tables-src');
export const TABLE_IMAGES_DIR = path.join(IMAGES_DIR, 'tables');

/** The site on GitHub Pages. The paste pages and their images are published under articles/. */
export const SITE_URL = 'https://sweslo17.github.io/taipei-marathon-2026/';
export const ARTICLES_URL = `${SITE_URL}articles/`;
/** The site address as printed on a card: no scheme, no trailing slash. */
export const SITE_LABEL = SITE_URL.replace(/^https?:\/\//, '').replace(/\/$/, '');
