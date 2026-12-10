export function readMenuPhoto(file) {
  return new Promise((resolve,reject)=>{
    if (!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>4*1024*1024) {reject(new Error('Choose a JPEG, PNG or WebP photo under 4 MB.'));return;}
    const url=URL.createObjectURL(file), image=new Image();
    image.onload=()=>{try {
      if(image.width*image.height>20000000)throw new Error('Choose a photo smaller than 20 megapixels.');
      const scale=Math.min(1,900/Math.max(image.width,image.height)),canvas=document.createElement('canvas');
      canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));
      const context=canvas.getContext('2d');context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(image,0,0,canvas.width,canvas.height);
      resolve(canvas.toDataURL('image/jpeg',.82));
    }catch(error){reject(error);}finally{URL.revokeObjectURL(url);}};
    image.onerror=()=>{URL.revokeObjectURL(url);reject(new Error('This photo could not be opened. Try another image.'));};
    image.src=url;
  });
}
