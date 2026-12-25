// Both a real selection and a described slot are targets. Geometry scales
// the whole recommendation. A perfect contour cannot save a poor size fit.
const closeness=x=>Math.min(x,1/x);
const unit=x=>Math.max(0,Math.min(1,x));
export function placementFit(rw,rh,shape=1,risk=0){
 if(!(rw>0&&rh>0&&Number.isFinite(rw*rh)))return 0;
 const size=Math.sqrt(closeness(rw)*closeness(rh));
 return size*closeness(rw/rh)**.35*(.8+.2*unit(shape))*(1-unit(risk));
}
export function placementScore(match,similar,fit){
 // Renormalize the former 50 : 30 ratio after moving fit out of the sum.
 return (.625*unit(match)+.375*unit(similar))*unit(fit);
}
