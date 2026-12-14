import {neighborEvidence} from './matching-neighbors.js';
self.onmessage=({data})=>self.postMessage(neighborEvidence(data.vectors,data.assets,data.requests));
