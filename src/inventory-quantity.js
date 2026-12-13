// Keep the existing numeric storage format, but do arithmetic in hundredths.
const units=value=>Math.round(value*100);
export const validInventoryQuantity=value=>Number.isFinite(value)&&
  Number.isSafeInteger(units(value))&&units(value)/100===value;
export const addQuantity=(a,b)=>(units(a)+units(b))/100;
