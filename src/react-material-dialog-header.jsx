import React from 'react';

export function MaterialDialogHeader({title,onCancel,onApply,applyDisabled,applyId,cancelId,className='',applyLabel='应用',focusCancel=false}){
  return <header className={`dialog-head asset-edit-head material-action-head ${className}`}>
    <button type="button" className="material-dialog-cancel" autoFocus={focusCancel} id={cancelId} onClick={onCancel}>取消</button>
    <h2>{title}</h2>
    <button type="button" className="btn primary material-dialog-apply" id={applyId}
      disabled={applyDisabled} onClick={onApply}>{applyLabel}</button>
  </header>;
}
