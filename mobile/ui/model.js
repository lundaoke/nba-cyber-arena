export function initModelSettings(api,refresh){
  const form=document.getElementById('mobile-model');
  const status=document.getElementById('mobile-model-status');
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    const fields=form.elements,clear=e.submitter?.value==='clear';
    const payload=clear?{clear:true}:{baseUrl:fields.baseUrl.value.trim(),model:fields.model.value.trim(),key:fields.secret.value.trim()};
    fields.secret.value='';
    try{
      await api('/api/mobile-model',payload);
      await refresh();
      status.textContent=clear?'已恢复离线模式':'模型已加入教练列表，选择该教练后才会发出请求。';
      if(clear)form.reset();
    }catch(err){status.textContent=err.message}
  });
}
