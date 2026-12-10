import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeSVGTree } from '../../src/importers.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const element = (name, attrs = {}, children = [], namespaceURI = SVG_NS) => ({
  nodeType: 1,
  localName: name,
  namespaceURI,
  attributes: Object.entries(attrs).map(([attrName, value]) => ({ name: attrName, value })),
  children,
});

test('SVG import keeps only supported geometry and inert geometry attributes', () => {
  const tree = sanitizeSVGTree(element('svg', {
    width: '20mm', viewBox: '0 0 20 20', onload: 'run()', style: 'background:url(https://example.invalid/x)',
  }, [
    element('script', {}, [element('path', { d: 'M0 0 L20 20' })]),
    element('foreignObject', {}, [element('div', {}, [])]),
    element('g', { transform: 'translate(1 2)', onclick: 'run()' }, [
      element('path', { d: 'M0 0 L10 10', fill: 'red', 'xlink:href': 'javascript:run()' }),
      element('image', { href: 'https://example.invalid/image.svg' }),
      element('path', { d: 'M1 1 L2 2' }, [], 'http://www.w3.org/1999/xhtml'),
    ]),
  ]));

  assert.equal(tree.tag, 'svg');
  assert.deepEqual(Object.keys(tree.attrs), ['width', 'viewBox']);
  assert.equal(tree.children.length, 1);
  assert.equal(tree.children[0].tag, 'g');
  assert.deepEqual(Object.keys(tree.children[0].attrs), ['transform']);
  assert.equal(tree.children[0].children.length, 1);
  assert.equal(tree.children[0].children[0].tag, 'path');
  assert.deepEqual(Object.keys(tree.children[0].children[0].attrs), ['d']);
});

test('SVG import rejects non-SVG roots and foreign namespaces', () => {
  assert.equal(sanitizeSVGTree(element('html')), null);
  assert.equal(sanitizeSVGTree(element('svg', {}, [], 'http://www.w3.org/1999/xhtml')), null);
});
