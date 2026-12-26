// Temporary shim bridging cheerio-select@2.1.0 / css-select@5.2.2 onto
// patched domutils@4.1.2. domutils v4 removed the domhandler type-guard
// re-exports and findOneChild; re-exporting them here preserves full
// domutils@3 API compatibility while running the patched v4 implementation.
// Remove this directory and its package.json override once cheerio and
// cheerio-select publish releases depending on domutils@^4.1.0.
export * from 'domutils-v4';
export {
  hasChildren,
  isCDATA,
  isComment,
  isDocument,
  isTag,
  isText,
} from 'domhandler';

export function findOneChild(test, nodes) {
  return nodes.find(test);
}
