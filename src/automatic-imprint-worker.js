import {automaticImprint} from './material-postprocess.js';

self.onmessage=async({data:{image,kindDetail,source}})=>{
  try{self.postMessage({request:await automaticImprint(image,kindDetail,source)});}
  catch(error){self.postMessage({error:error.message});}
  finally{image.close();}
};
