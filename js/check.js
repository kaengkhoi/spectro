// ถ้าแอปไม่เริ่มทำงาน ให้บอกผู้ใช้ ไม่ใช่ปล่อยให้ปุ่มกดไม่ติดเฉย ๆ — เขียนแบบเก่าเพื่อให้ทำงานได้ทุกเครื่อง
window.addEventListener('load', function () {
  var file = location.protocol === 'file:';   // ดับเบิลคลิกเปิดไฟล์จากโฟลเดอร์: เบราว์เซอร์ไม่ให้โหลดส่วนของแอป
  setTimeout(function () {
    if (document.body.getAttribute('data-ready') === '1') return;
    var p = document.createElement('p'), s = document.createElement('span'), a, m = document.getElementsByTagName('main')[0];
    p.className = 'msg bad'; p.appendChild(s);
    if (file) {
      s.appendChild(document.createTextNode('แอปทำงานจากไฟล์ในเครื่องไม่ได้ ให้เปิดที่ '));
      a = document.createElement('a'); a.href = 'https://kaengkhoi.github.io/spectro/'; a.appendChild(document.createTextNode('kaengkhoi.github.io/spectro')); s.appendChild(a);
    } else s.appendChild(document.createTextNode('แอปเปิดไม่สำเร็จ ลองโหลดหน้านี้ใหม่ ถ้ายังไม่ได้ ให้อัปเดต Chrome หรือ Safari เป็นรุ่นล่าสุด'));
    m.insertBefore(p, m.firstChild);
  }, file ? 300 : 7000);
});
