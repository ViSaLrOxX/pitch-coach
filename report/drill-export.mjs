export function textDownload(name, text){
  const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
  const link=document.createElement('a');
  link.href=url;
  link.download=name;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
}
export const byId=id=>document.getElementById(id);
export function element(tag,text){
  const node=document.createElement(tag);
  node.textContent=text;
  return node;
}
