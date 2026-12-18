import {MAX_FILE,collect,encodeBackup,readBackup,label,makePlan,applyPlan} from 'city/tokyo-save-formats';

const css=[
  '#tw-save-dialog{box-sizing:border-box;width:min(560px,calc(100vw - 24px));max-height:calc(100dvh - 24px);overflow:auto;padding:20px;border:1px solid #c8d0c2;border-radius:10px;background:#f9f6ed;color:#183b31;box-shadow:0 18px 60px #182c2866}',
  '#tw-save-dialog::backdrop{background:#132c25a6}',
  '#tw-save-dialog header,#tw-save-dialog .tw-save-actions{display:flex;align-items:center;gap:9px;flex-wrap:wrap}',
  '#tw-save-dialog header h2{margin:0;flex:1;font-size:22px;font-weight:700}',
  '#tw-save-dialog p{margin:.65rem 0;font-size:.95rem;line-height:1.55}',
  '#tw-save-dialog button,#tw-save-dialog .tw-save-pick{padding:8px 12px;border:1px solid #c2cfbd;border-radius:6px;font-weight:600;background:#e7eddf;font:inherit;color:#1d493a;min-height:40px;cursor:pointer}',
  '#tw-save-dialog button:not(:disabled):hover,#tw-save-dialog .tw-save-pick:hover{background:#dfe7d5}',
  '#tw-save-dialog button:focus-visible,#tw-save-dialog input:focus-visible,#tw-save-dialog .tw-save-pick:focus-within{outline:2px solid #3e735d;outline-offset:2px}',
  '#tw-save-dialog button:disabled{opacity:.5;cursor:default}',
  '#tw-save-dialog #tw-save-commit{background:#24634f;color:#fff;border-color:#24634f}',
  '#tw-save-dialog #tw-save-commit:not(:disabled):hover{background:#174e3d}',
  '#tw-save-dialog label{display:inline-flex;align-items:center;gap:8px}',
  '#tw-save-dialog .tw-save-pick{position:relative}',
  '#tw-save-dialog .tw-save-pick input{position:absolute;inset:0;width:100%;opacity:0;cursor:pointer}',
  '#tw-save-dialog ul{display:grid;list-style:none;padding:0;margin:.7rem 0;border-top:1px solid #c8d0c2}',
  '#tw-save-dialog li{padding:6px 0;border-bottom:1px solid #c8d0c2}',
  '#tw-save-dialog #tw-save-status[data-error=true]{color:#8e381f}',
  '#tw-save-dialog [hidden]{display:none!important}',
  '.tw-save-open{display:inline-block;margin:9px 0 0;padding:4px 0;border:0;background:transparent;color:#366854;font-size:13px;text-decoration:underline;text-underline-offset:3px}',
  '.settings-sheet .tw-save-open{display:block;margin:.72rem 0 .2rem}'
].join('\n');
function el(tag,parent,props={}){
  const e=document.createElement(tag);Object.assign(e,props);parent?.append(e);return e;
}
export function installSaveControls(){
  const start=document.getElementById('start-button'),setting=document.getElementById('reset-position');
  if(!start||!setting||document.getElementById('tw-save-dialog'))return;
  const d=el('dialog',document.body,{id:'tw-save-dialog'});
  if(typeof d.showModal!=='function'){d.remove();return;}
  el('style',document.head,{textContent:css});
  d.setAttribute('aria-labelledby','tw-save-title');
  const header=el('header',d);
  el('h2',header,{id:'tw-save-title',textContent:'本机存档'});
  const button=(parent,text,other={})=>el('button',parent,{textContent:text,type:'button',...other});
  const close=button(header,'关闭');
  el('p',d,{textContent:'新版与旧版分开保存。可把这个浏览器读得到的旧版进度复制到新版；旧版不会改动。'});
  const actions=el('div',d,{className:'tw-save-actions'});
  const copy=button(actions,'查看可复制的旧版进度');
  const download=button(actions,'导出新版备份');
  const picker=el('label',actions,{className:'tw-save-pick',textContent:'选择备份文件'});
  const file=el('input',picker,{type:'file',accept:'.json,application/json'});
  file.setAttribute('aria-label','选择备份文件');
  const photosLabel=el('label',el('p',d),{});
  const photos=el('input',photosLabel,{type:'checkbox'});
  photosLabel.append('同时携带取景缩略图（默认不包含）');
  const status=el('p',d,{id:'tw-save-status'});
  status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const list=el('ul',d,{hidden:true});
  const choices=el('div',d,{className:'tw-save-actions',hidden:true});
  const commit=button(choices,'应用所选内容并重新载入',{id:'tw-save-commit',disabled:true});
  const cancel=button(choices,'取消预览');
  let returnTo,plan=[],choice=[],source=null,ticket=0;
  const store=()=>globalThis.localStorage;
  const say=(s,error=false)=>{status.textContent=s;status.dataset.error=String(error);};
  function discard(){
    plan=[];choice=[];source=null;++ticket;file.value='';list.replaceChildren();list.hidden=choices.hidden=true;commit.disabled=true;
  }
  const starters=[start,setting];
  for(const after of starters){
    const opener=button(null,'存档备份与迁移',{className:'tw-save-open'});
    after.insertAdjacentElement('afterend',opener);
    opener.onclick=()=>{
      returnTo=opener;discard();photos.checked=false;
      say('不会自动导入，也不会联网。不勾选现有分类，就不会覆盖该分类。');
      d.showModal();close.focus();
    };
  }
  d.addEventListener('close',()=>{discard();returnTo?.focus();});
  // Native dialog handles Tab and Escape without also toggling the game pause.
  d.addEventListener('keydown',e=>e.stopPropagation());
  d.addEventListener('keyup',e=>e.stopPropagation());
  close.onclick=()=>d.close();
  cancel.onclick=()=>{discard();say('已取消预览，没有改动存档。');};
  function errorMessage(e){
    if(e?.code==='invalid-file')return '无法读取。请选择此游戏导出的 JSON 存档备份。';
    if(e?.code==='too-large')return '备份超过 2.1 MB，未读取。';
    if(e?.code==='invalid-group')return '备份中的「'+label(e.key)+'」不符合本版格式，未导入。';
    if(e?.code==='target-too-large')return '已有「'+label(e.key)+'」异常过大。为避免覆盖，已停止。';
    if(e?.code==='conflict')return '该分类刚在其他标签页改动。请重新预览。';
    if(e?.code==='rolled-back')return '写入失败，已还原改动。请检查存储权限或可用空间。';
    if(e?.code==='rollback-incomplete')return '写入失败，部分分类不能还原：'+e.incomplete.map(label).join('、')+'。未自动重载，请先导出当前备份。';
    return '浏览器限制读取、写入或下载。请使用原先保存进度的浏览器和用户配置。';
  }
  function preview(data,skipped,legacy){
    plan=makePlan(store(),data);choice=[];list.replaceChildren();
    const skippedText=skipped.length?'未使用异常分类：'+skipped.map(label).join('、')+'。':'';
    if(!plan.length){
      list.hidden=choices.hidden=true;commit.disabled=true;
      say((legacy?'这个浏览器的当前用户配置中没有可复制的旧版进度。':'备份没有可导入的分类。')+skippedText);
      return;
    }
    list.hidden=choices.hidden=false;
    const sync=()=>{commit.disabled=!choice.some(x=>x.mark.checked);};
    for(const row of plan){
      const li=el('li',list),lab=el('label',li);
      const mark=el('input',lab,{type:'checkbox',checked:row.type==='add',disabled:row.type==='same'});
      const action=row.type==='add'?'导入新分类':row.type==='same'?'内容一致，无需改动':'现有内容，勾选才整体替换';
      const count=row.k==='tokyo-walk-settings'?' 项':row.k==='tokyo-room-actions-v1'?' 个房间（以及随身袋）':' 条';
      lab.append(row.category+' · '+row.count+count+(row.photos===null?'':'／'+row.photos+' 张缩略图')+' · '+action);
      choice.push({mark,row});mark.onchange=sync;
    }
    sync();
    say('仅预览。应用后会重新载入并退出当前游玩位置；旧版和未勾选的分类都不受影响。'+skippedText);
  }
  function inspect(){
    plan=[];choice=[];list.replaceChildren();list.hidden=choices.hidden=true;commit.disabled=true;
    try{
      if(source?.legacy){
        const {data,skipped}=collect(store(),{legacy:true,includePhotos:photos.checked});
        preview(data,skipped,true);
      }else if(source?.text){
        preview(readBackup(source.text,{includePhotos:photos.checked}),[],false);
      }
    }catch(e){say(errorMessage(e),true);}
  }
  copy.onclick=()=>{discard();source={legacy:true};inspect();};
  photos.onchange=()=>{if(source)inspect();};
  file.onchange=async()=>{
    const selected=file.files?.[0];discard();
    if(!selected)return;
    if(selected.size>MAX_FILE){say(errorMessage({code:'too-large'}),true);return;}
    const at=ticket;
    say('正在本地校验备份文件…');
    try{
      const text=await selected.text();
      if(at!==ticket||!d.open)return;
      source={text};inspect();
    }catch(e){if(at===ticket&&d.open)say(errorMessage(e),true);}
  };
  download.onclick=()=>{
    try{
      const {data,skipped}=collect(store(),{includePhotos:photos.checked});
      if(!Object.keys(data).length){say('新版尚无可导出的存档。'+(skipped.length?'异常分类已跳过。':''));return;}
      const content=encodeBackup(data);
      const name='东京漫步-本机存档-'+new Date().toISOString().slice(0,10)+'.json';
      const url=URL.createObjectURL(new Blob([content],{type:'application/json;charset=utf-8'}));
      const a=el('a',d,{href:url,download:name,hidden:true});a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),15000);
      say('已请求保存备份文件。'+(skipped.length?'未导出异常分类：'+skipped.map(label).join('、')+'。':''));
    }catch(e){say(errorMessage(e),true);}
  };
  commit.onclick=()=>{
    const picked=choice.filter(x=>x.mark.checked).map(x=>x.row);
    if(!picked.length)return;
    let changed;
    try{changed=applyPlan(store(),picked,{overwrite:true});}
    catch(e){
      say(errorMessage(e),true);
      if(e.code==='conflict'||e.code==='rollback-incomplete')discard();
      return;
    }
    if(changed){discard();say('已写入 '+changed+' 个分类，正在重新载入。');location.reload();}
  };
}
