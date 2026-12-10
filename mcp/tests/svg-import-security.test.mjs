import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSVGTree } from '../../src/importers.js';

test('SVG import keeps only supported geometry and inert geometry attributes', () => {
  const tree = parseSVGTree(`<?xml version="1.0"?>
    <svg xmlns="http://www.w3.org/2000/svg" width="20mm" viewBox="0 0 20 20" onload="run()" style="background:url(https://example.invalid/x)">
      <script><path d="M0 0 L20 20"/></script>
      <foreignObject><div><path d="M0 0 L20 20"/></div></foreignObject>
      <g transform="translate(1 2)" onclick="run()">
        <path d="M0 0 L10 10" fill="red" xlink:href="javascript:run()"/>
        <image href="https://example.invalid/image.svg"/>
        <path xmlns="http://www.w3.org/1999/xhtml" d="M1 1 L2 2"/>
      </g>
    </svg>`);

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
  assert.throws(() => parseSVGTree('<html/>'), /doesn't look like an SVG/);
  assert.throws(() => parseSVGTree('<svg xmlns="http://www.w3.org/1999/xhtml"/>'), /doesn't look like an SVG/);
  assert.throws(() => parseSVGTree('<!DOCTYPE svg [<!ENTITY x "boom">]><svg/>'), /doesn't look like an SVG/);
  assert.throws(() => parseSVGTree('<svg><g></svg>'), /doesn't look like an SVG/);
  assert.throws(() => parseSVGTree('not xml<svg/>'), /doesn't look like an SVG/);
  assert.throws(() => parseSVGTree('<svg width="20"viewBox="0 0 20 20"/>'), /doesn't look like an SVG/);
  assert.throws(() => parseSVGTree('<svg>&custom;</svg>'), /doesn't look like an SVG/);
});
