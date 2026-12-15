import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Window} from 'happy-dom';
import {installInputFocus,showDialog} from '../src/input-focus.js';

test('pointer-opened dialogs avoid accidental button focus without hiding keyboard focus',()=>{
  const win=new Window();
  const doc=win.document;
  const dispose=installInputFocus(doc);
  const modal=doc.createElement('dialog');
  doc.body.append(modal);
  const first=doc.createElement('button');
  modal.append(first);
  // Simulate the UA focusing its first available button in showModal.
  modal.showModal=()=>first.focus();
  doc.dispatchEvent(new win.PointerEvent('pointerdown',{pointerType:'touch'}));
  showDialog(modal);
  assert.equal(doc.activeElement,modal);
  win.addEventListener('keydown',event=>event.stopPropagation(),true);
  modal.dispatchEvent(new win.KeyboardEvent('keydown',{key:'Tab',bubbles:true}));
  assert.equal(doc.documentElement.hasAttribute('data-pointer-input'),false);
  showDialog(modal);
  assert.equal(doc.activeElement,first);
  doc.dispatchEvent(new win.PointerEvent('pointerdown',{pointerType:'mouse'}));
  first.setAttribute('autofocus','');
  showDialog(modal);
  assert.equal(doc.activeElement,first);
  const field=doc.createElement('input');
  modal.append(field);
  modal.showModal=()=>field.focus();
  showDialog(modal);
  assert.equal(doc.activeElement,field);
  dispose();
  doc.dispatchEvent(new win.PointerEvent('pointerdown'));
  assert.equal(doc.documentElement.hasAttribute('data-pointer-input'),false);
  win.close();
});
