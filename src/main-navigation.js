export function mainSection(route,importMode='material'){
  if(['series','library','assetDetail'].includes(route))return 'library';
  if(['works','projectPreview','editor','templates','trash'].includes(route))return 'works';
  if(route==='import')return importMode==='work'?'works':'library';
  return route==='matching'||route==='data'?route:null;
}

// A tab remembers its own nested pages. Browser history remains available for
// hardware Back, while in-app Back never jumps into a different main tab.
export function createMainNavigation(){
  const locations=new Map(),stacks=new Map();
  return {
    visit(snapshot,nextRoute,{nested=false,back=false,replaceHistory=false,importMode='material'}={}){
      const section=mainSection(snapshot.route,importMode),target=mainSection(nextRoute,importMode);
      if(!section)return;
      // Import is a temporary flow opened from a tab. It must never replace
      // that tab's remembered page, including when another tab is visited.
      if(snapshot.route!=='import')locations.set(section,structuredClone(snapshot));
      if(!back&&!replaceHistory&&snapshot.route!=='import'&&nextRoute!=='import'&&section===target&&(nested||nextRoute!==snapshot.route)){
        const stack=stacks.get(section)||[];
        stack.push(structuredClone(snapshot));
        if(stack.length>24)stack.shift();
        stacks.set(section,stack);
      }
    },
    record(snapshot,importMode='material'){
      const section=mainSection(snapshot.route,importMode);
      if(section&&snapshot.route!=='import')locations.set(section,structuredClone(snapshot));
    },
    last(section,valid=()=>true){
      const snapshot=locations.get(section);
      return snapshot&&valid(snapshot)?structuredClone(snapshot):null;
    },
    returnTo(section,match){
      const stack=stacks.get(section)||[];
      const at=stack.findLastIndex(match);
      return at<0?null:stack.splice(at)[0];
    },
    back(section,valid=()=>true){
      const stack=stacks.get(section)||[];
      while(stack.length){const snapshot=stack.pop();if(valid(snapshot))return snapshot;}
      return null;
    },
    reset(){locations.clear();stacks.clear();}
  };
}
