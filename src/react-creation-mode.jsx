import React from 'react';
import {CREATION_METHODS} from './creation-methods.js';
export function CreationModePicker({value,onChange,id='match-creation-mode'}){
 return <label>创作模式<select id={id} value={value==='hybrid'?'hybrid':'edit'} onChange={event=>onChange(event.target.value)}>{CREATION_METHODS.filter(([mode])=>mode!=='draw').map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>;
}
