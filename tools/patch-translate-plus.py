import json,os,shutil
here=os.path.dirname(os.path.abspath(__file__))+'/../translate-plus'
src=here+'/original';d=here+'/build'
shutil.rmtree(d,ignore_errors=True);os.makedirs(d)
s=open(src+'/index.js').read()
def rep(a,b):
    global s
    assert s.count(a)==1,(s.count(a),a); s=s.replace(a,b)
# 1. remember which message needs drawing again, and only say which message it is
rep("try{return n.dispatch({type:`MESSAGE_UPDATE`,message:r}),!0}","redrawIds.add(t);try{return n.dispatch({type:`MESSAGE_UPDATE`,message:{id:t,channel_id:e}}),!0}")
rep("function dt(){try{return valenced.discord.common.flux?.Dispatcher}","var redrawIds=new Set;function dt(){try{return valenced.discord.common.flux?.Dispatcher}")
# 2. mark that row as changed (2 = update), or native keeps the old text on screen
rep("function(e){try{Sr(e)}catch(e){s(`[Translate] row rewrite failed:`,e)}return e}","function(e){try{Sr(e);e?.type===1&&redrawIds.delete(e.message?.id)&&(e.changeType=2)}catch(e){s(`[Translate] row rewrite failed:`,e)}return e}")
# 3. ordinary text nodes, the form other plugins use
rep("a=[i?`${r.text}\\n`:r.text];i&&a.push({type:vr,content:[i]})","a=[{type:`text`,content:i?`${r.text}\\n`:r.text}];i&&a.push({type:vr,content:[{type:`text`,content:i}]})")
# 4. one button: tap translates, hold picks the language. None in servers used for bookings
rep("{key:e.key,onPress:e.onPress,accessibilityRole","{key:e.key,onPress:e.onPress,onLongPress:e.onLongPress,accessibilityRole")
rep("onPress:r,busy:t,children:Dn()","onPress:r,onLongPress:function(){return Mn(e)},busy:t,children:Dn()")
import re
m=re.search(r"valenced\.react\.React\.createElement\(An,\{key:`translate-composer-language`\}\),",s);assert m
s=s.replace(m.group(0),"")
m=re.findall(r"R\(\)\.composerButton\?",s);assert len(m)==1,m
s=s.replace(m[0],"R().composerButton&&!inBookingServer()?")
rep("var redrawIds=new Set;","var redrawIds=new Set;function inBookingServer(){try{var e=valenced.discord.flux.Stores,t=e.ChannelStore.getChannel(e.SelectedChannelStore.getChannelId())?.guild_id;return!!t&&!!globalThis.benTools?.isBookingServer?.(t)}catch{return!1}}")
open(d+'/index.js','w').write(s)
m=json.load(open(src+'/manifest.json'));m['version']='0.8.1.2'
json.dump(m,open(d+'/manifest.json','w'),indent='\t',ensure_ascii=False)
shutil.copy(here+'/../LICENSE',d+'/LICENSE')
shutil.copy(here+'/CHANGES.txt',d+'/CHANGES.txt')
