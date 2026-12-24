// ถ้าแอปไม่เริ่มทำงาน (เบราว์เซอร์เก่า หรือเน็ตหลุดกลางทาง) ให้บอกผู้ใช้ ไม่ใช่ปล่อยให้ปุ่มกดไม่ติดเฉย ๆ — เขียนแบบเก่าเพื่อให้ทำงานได้ทุกเครื่อง
window.addEventListener('load', function () {
  setTimeout(function () {
    if (document.body.getAttribute('data-ready') === '1') return;
    var p = document.createElement('p'), m = document.getElementsByTagName('main')[0];
    p.className = 'msg bad';
    p.appendChild(document.createTextNode('แอปเปิดไม่สำเร็จ ลองโหลดหน้านี้ใหม่ ถ้ายังไม่ได้ ให้อัปเดต Chrome หรือ Safari เป็นรุ่นล่าสุด'));
    m.insertBefore(p, m.firstChild);
  }, 7000);
});
