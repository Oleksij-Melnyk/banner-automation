(function() {
  const downloadBtn    = document.getElementById('downloadBtn');
  const textInput      = document.getElementById('textInput');
  const sizeInput      = document.getElementById('textSizeInput');
  const skewAngleInput = document.getElementById('skew_angle');
  const canvas         = document.getElementById('canvas');
  const ctx            = canvas.getContext('2d');
  const geoSelect      = document.getElementById('geoSelect');
  const currencySelect = document.getElementById('currencySelect');
  const directionSelect = document.getElementById('directionSelect');
  const oneImageBtn = document.getElementById('oneImageBtn');
  const manyImagesBtn = document.getElementById('manyImagesBtn');
  const canvasContainer = document.getElementById('canvasContainer');
  const galleryContainer = document.getElementById('galleryContainer');

  let rectX = 0;
  let rectY = 0;
  let rectW = 450;

  let currentFontSize = 45;
  let currentAngle = 0;
  let currentAlign = 'center';
  let currentColor = '#000000';
  const fontWeight = 900;

  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.onload = () => {
    if (sizeInput) sizeInput.value = currentFontSize;
    drawCanvas();
  };
  image.src = '';

  function getScaleOffsets() {
    const cw = canvas.width;
    const ch = canvas.height;
    const scale = Math.min(cw / image.width, ch / image.height);
    const w = image.width * scale;
    const h = image.height * scale;
    return { scale, ox: (cw - w) / 2, oy: (ch - h) / 2 };
  }

  function drawCanvas() {
    if (!image.width) return;
    const { scale, ox, oy } = getScaleOffsets();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, ox, oy, image.width * scale, image.height * scale);

    const txt = textInput?.value.trim().toUpperCase() || '';
    if (!txt) return;

    const fs = parseInt(sizeInput?.value, 10);
    if (!isNaN(fs)) currentFontSize = fs;
    const ang = parseFloat(skewAngleInput?.value);
    if (!isNaN(ang)) currentAngle = ang;

    const rad = currentAngle * Math.PI / 180;
    const skew = Math.tan(rad);
    const cx = ox + rectX * scale;
    const cy = oy + rectY * scale;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.transform(1, 0, skew, 1, 0, 0);
    ctx.rotate(-rad);

    ctx.font = `${fontWeight} italic ${currentFontSize * scale}px Inter`;
    ctx.fillStyle = currentColor;
    ctx.textAlign = currentAlign;
    ctx.textBaseline = 'middle';

    let x0;
    if (currentAlign === 'left') x0 = -rectW / 2 * scale;
    else if (currentAlign === 'right') x0 = rectW / 2 * scale;
    else x0 = 0;

    ctx.fillText(txt, x0, 0);
    ctx.restore();
  }

  textInput?.addEventListener('input', drawCanvas);
  sizeInput?.addEventListener('input', drawCanvas);
  skewAngleInput?.addEventListener('input', drawCanvas);

  function selectDisplayMode(mode) {
    if (mode === 'one') {
      oneImageBtn?.classList.add('selected');
      manyImagesBtn?.classList.remove('selected');
      canvasContainer.style.display = 'flex';
      galleryContainer.style.display = 'none';
    } else if (mode === 'many') {
      manyImagesBtn?.classList.add('selected');
      oneImageBtn?.classList.remove('selected');
      canvasContainer.style.display = 'none';
      galleryContainer.style.display = 'flex';
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      loadGalleryImages();
    }
  }

  function loadGalleryImages() {
    if (!galleryContainer) return;
    galleryContainer.innerHTML = ''; 

    const selectedGeo = geoSelect.value;
    const selectedCurrency = currencySelect.value;

    const filteredTemplates = window.templates.filter(template => {
      if (!selectedGeo && !selectedCurrency && !directionSelect.value) {
        return true;
      }

      const hasGeo = !selectedGeo || (Array.isArray(template.geo_list) && template.geo_list.includes(selectedGeo));
      const hasCurrency = !selectedCurrency || (Array.isArray(template.currency_list) && template.currency_list.includes(selectedCurrency));
      const hasDirection = !directionSelect.value || template.direction === directionSelect.value;

      return hasGeo && hasCurrency && hasDirection;
    });

    filteredTemplates.forEach(template => {
      const wrapper = document.createElement('div');
      wrapper.classList.add('gallery-item-wrapper');
      
      const img = document.createElement('img');
      img.src = `index.php?action=get_image&url=${encodeURIComponent(template.image_url)}`;
      img.alt = template.template_name || 'Template Image';
      img.setAttribute('data-template-id', template.id);
      
      
      img.addEventListener('click', function(e) {
        if (e.button === 0) {
          selectDisplayMode('one');
          
          image.src = `index.php?action=get_image&url=${encodeURIComponent(template.image_url)}`;
          
          if (template.text_size) {
            currentFontSize = parseInt(template.text_size, 10);
            if (sizeInput) sizeInput.value = currentFontSize;
          }
          
          currentAngle = template.skew_angle !== undefined ? parseFloat(template.skew_angle) : 0;
          if (skewAngleInput) skewAngleInput.value = currentAngle;
          
          if (template.text_alignment) {
            currentAlign = template.text_alignment;
          }
          if (template.text_color) {
            currentColor = template.text_color;
          }
          if (template.position_x) {
            rectX = parseInt(template.position_x, 10);
          }
          if (template.position_y) {
            rectY = parseInt(template.position_y, 10);
          }
          
          drawCanvas();
        }
      });

      wrapper.addEventListener('contextmenu', function(e) {
        e.preventDefault(); 
        wrapper.classList.toggle('selected');
        
        if (wrapper.classList.contains('selected')) {
          if (!wrapper.querySelector('.check-icon')) {
            const checkIcon = document.createElement('img');
            checkIcon.src = 'assets/images/check_circle_outline.svg';
            checkIcon.classList.add('check-icon');
            wrapper.appendChild(checkIcon);
          }
        } else {
          const checkIcon = wrapper.querySelector('.check-icon');
          if (checkIcon) {
            checkIcon.remove();
          }
        }
      });
      
      wrapper.appendChild(img);
      galleryContainer.appendChild(wrapper);
    });
  }

  oneImageBtn?.addEventListener('click', () => selectDisplayMode('one'));
  manyImagesBtn?.addEventListener('click', () => selectDisplayMode('many'));

  selectDisplayMode('many');

  downloadBtn?.addEventListener('click', async () => {
    const promo = textInput.value.trim().toUpperCase() || 'PROMOCODE';
    
    const selectedImages = document.querySelectorAll('.gallery-item-wrapper.selected');
    if (selectedImages.length > 0) {
      try {
        const zip = new JSZip();
        
        const processPromises = Array.from(selectedImages).map(async (wrapper) => {
          const img = wrapper.querySelector('img');
          const templateId = img.getAttribute('data-template-id');
          const template = window.templates.find(t => t.id === parseInt(templateId, 10));
          
          if (!template) {
            return;
          }

          const canvas = document.createElement('canvas');
          canvas.width = 1000;
          canvas.height = 1000;
          const ctx = canvas.getContext('2d');
          
          const image = new Image();
          image.crossOrigin = 'anonymous';
          
          await new Promise((resolve, reject) => {
            image.onload = resolve;
            image.onerror = (e) => reject(new Error(`Failed to load image: ${e.message}`));
            image.src = img.src;
          });
          
          const scale = Math.min(canvas.width / image.width, canvas.height / image.height);
          const w = image.width * scale;
          const h = image.height * scale;
          const ox = (canvas.width - w) / 2;
          const oy = (canvas.height - h) / 2;
          ctx.drawImage(image, ox, oy, w, h);
          
          if (promo) {
            const rad = (template.skew_angle || 0) * Math.PI / 180;
            const skew = Math.tan(rad);
            const tx = ox + (template.position_x || 0) * scale;
            const ty = oy + (template.position_y || 0) * scale;
            
            ctx.save();
            ctx.translate(tx, ty);
            ctx.transform(1, 0, skew, 1, 0, 0);
            ctx.rotate(-rad);
            
            ctx.font = `900 italic ${(template.text_size || 45) * scale}px Inter`;
            ctx.fillStyle = template.text_color || '#000000';
            ctx.textAlign = template.text_alignment || 'center';
            ctx.textBaseline = 'middle';
            
            let x0;
            if (ctx.textAlign === 'left') x0 = -rectW/2 * scale;
            else if (ctx.textAlign === 'right') x0 = rectW/2 * scale;
            else x0 = 0;
            
            ctx.fillText(promo, x0, 0);
            ctx.restore();
          }
          
          const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
          if (!blob) {
            throw new Error('Failed to create blob from canvas');
          }

          const geo = template.geo_list?.[0] || 'GEO';
          const cur = template.currency_list?.[0] || 'CUR';
          const dir = template.direction || 'DIR';
          const filename = `${promo}_${geo}_${cur}_${dir}.png`;
          
          zip.file(filename, blob);
        });

        await Promise.all(processPromises);
        
        const content = await zip.generateAsync({
          type: 'blob'
        });

        if (!content || content.size === 0) {
          throw new Error('Generated ZIP file is empty');
        }

        const url = URL.createObjectURL(content);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${promo}_templates.zip`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      } catch (error) {
        alert('Произошла ошибка при создании архива. Пожалуйста, попробуйте еще раз.');
      }
    } else {
      const off = document.createElement('canvas');
      off.width = 1000;
      off.height = 1000;
      const octx = off.getContext('2d');
      
      octx.clearRect(0, 0, off.width, off.height);
      const scale = Math.min(off.width / image.width, off.height / image.height);
      const w = image.width * scale;
      const h = image.height * scale;
      const ox = (off.width - w) / 2;
      const oy = (off.height - h) / 2;
      octx.drawImage(image, ox, oy, w, h);
      
      const txt = promo;
      if (txt) {
        const rad = currentAngle * Math.PI / 180;
        const skew = Math.tan(rad);
        const tx = ox + rectX * scale;
        const ty = oy + rectY * scale;
        
        octx.save();
        octx.translate(tx, ty);
        octx.transform(1, 0, skew, 1, 0, 0);
        octx.rotate(-rad);
        octx.font = `${fontWeight} italic ${currentFontSize * scale}px Inter`;
        octx.fillStyle = currentColor;
        octx.textAlign = currentAlign;
        octx.textBaseline = 'middle';
        let x0;
        if (currentAlign === 'left') x0 = -rectW/2 * scale;
        else if (currentAlign === 'right') x0 = rectW/2 * scale;
        else x0 = 0;
        octx.fillText(txt, x0, 0);
        octx.restore();
      }
      
      const geo = geoSelect.value.trim().toUpperCase();
      const cur = currencySelect.value.trim().toUpperCase();
      const dir = directionSelect.value.trim().toUpperCase();
      const name = `${promo}_${geo}_${cur}_${dir}.png`;
      
      off.toBlob(blob => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }, 'image/png');
    }
  });
  
    if (image.complete) drawCanvas();

  
  async function loadFreshData() {
    try {
      const response = await fetch(window.location.href, {
        headers: {
          'X-Requested-With': 'XMLHttpRequest'
        }
      });
      if (!response.ok) {
        throw new Error('Network response was not ok');
      }
      const data = await response.json();
      return data;
    } catch (error) {
      return null;
    }
  }

  function updateSelectOptions(select, options, defaultText) {
    select.innerHTML = `<option value="">${defaultText}</option>`;
    options.forEach(option => {
      if (option) {
        const optionElement = document.createElement('option');
        optionElement.value = option;
        optionElement.textContent = option;
        select.appendChild(optionElement);
      }
    });
  }

  document.addEventListener('DOMContentLoaded', function() {
    const geoSelect = document.getElementById('geoSelect');
    const currencySelect = document.getElementById('currencySelect');
    
    if (!geoSelect || !currencySelect) {
      return;
    }

    if (oneImageBtn) {
      oneImageBtn.style.pointerEvents = 'none';
      oneImageBtn.style.opacity = '0.5';
    }

    loadFreshData().then(data => {
      if (data) {
        window.templates = data.templates;
        updateSelectOptions(geoSelect, data.geos, 'Выберите гео');
        updateSelectOptions(currencySelect, data.currencies, 'Выберите валюту');
        loadGalleryImages();
      }
    });

    geoSelect.addEventListener('focus', async function() {
      const data = await loadFreshData();
      if (data) {
        window.templates = data.templates;
        updateSelectOptions(geoSelect, data.geos, 'Выберите гео');
      }
    });

    geoSelect.addEventListener('mousedown', async function() {
      const data = await loadFreshData();
      if (data) {
        window.templates = data.templates;
        updateSelectOptions(geoSelect, data.geos, 'Выберите гео');
      }
    });

    currencySelect.addEventListener('focus', async function() {
      const data = await loadFreshData();
      if (data) {
        window.templates = data.templates;
        updateSelectOptions(currencySelect, data.currencies, 'Выберите валюту');
      }
    });

    currencySelect.addEventListener('mousedown', async function() {
      const data = await loadFreshData();
      if (data) {
        window.templates = data.templates;
        updateSelectOptions(currencySelect, data.currencies, 'Выберите валюту');
      }
    });

    geoSelect.addEventListener('change', function() {
      loadGalleryImages();
    });
    currencySelect.addEventListener('change', function() {
      loadGalleryImages();
    });
    if (directionSelect) {
      directionSelect.addEventListener('change', function() {
        loadGalleryImages();
      });
    }

    selectDisplayMode('many');
  });
})();
