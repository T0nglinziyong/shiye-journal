import {evaluateLibrary} from './matching-experiment.js';

self.onmessage=({data})=>{
 try{
  const result=evaluateLibrary(data,progress=>self.postMessage({progress}));
  self.postMessage({result});
 }catch{
  self.postMessage({failed:true});
 }
};
