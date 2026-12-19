// المفتاح عام ومخصص للاستخدام في المتصفح؛ الحماية في دوال قاعدة البيانات.
self.SEG_STORE = { url: 'https://qfndgaxsvauygpekcmwl.supabase.co', key: 'sb_publishable_GiTDJq352_YtCD_vsBEetQ_WFUuoxik', price: '10 ريالات', buy: 'https://wa.me/message/ZQNHXPKZ5J6OF1' };
self.SEG_RPC = async (fn, body) => { const r = await fetch(`${SEG_STORE.url}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: SEG_STORE.key, 'Content-Profile': 'public', 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); if (!r.ok) throw Error('http ' + r.status); return r.json(); };
