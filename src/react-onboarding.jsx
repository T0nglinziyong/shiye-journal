import React,{useState} from 'react';

const steps=[
  {title:'先把素材收进来',icon:'＋',body:'从「添加」上传照片，检查识别结果，再确认素材与所属系列。'},
  {title:'需要时再找到它',icon:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.7"/><path d="m16 16 5 5"/></svg>,body:'在素材架搜索名称、标签或系列；打开一件素材，还能找相似素材。'},
  {title:'随手记录库存',icon:'▤',body:'在「数据」录入入库或使用记录，一笔记录可以关联多件素材。'},
  {title:'试着搭配一页',icon:'✧',body:'挑几件素材放进搭配，看看推荐，再摆到纸张上预览效果。'}
];

export function OnboardingDialog({onClose}){
  const [index,setIndex]=useState(0);
  const step=steps[index];
  return <div className="cloud-admin-backdrop onboarding-backdrop">
    <section className="onboarding-card" role="dialog" aria-modal="true" aria-labelledby="onboarding-title">
      <div className="onboarding-top"><span>拾页 · 新手教程</span>
        <button type="button" onClick={onClose} aria-label="跳过教程">跳过</button></div>
      <div className="onboarding-illustration" aria-hidden="true">{step.icon}</div>
      <p className="onboarding-progress">{index+1} / {steps.length}</p>
      <h2 id="onboarding-title">{step.title}</h2><p className="onboarding-body">{step.body}</p>
      <div className="onboarding-dots" aria-hidden="true">{steps.map((_,position)=><i key={position}
        className={position===index?'active':''}/>)}</div>
      <div className="onboarding-actions">
        {index>0?<button type="button" onClick={()=>setIndex(value=>value-1)}>上一步</button>:<span/>}
        <button type="button" className="primary" onClick={()=>index===steps.length-1?onClose():setIndex(value=>value+1)}>
          {index===steps.length-1?'开始使用':'下一步'}</button>
      </div>
    </section>
  </div>;
}
