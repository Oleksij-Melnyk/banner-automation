(function() {
  // Select first template if available
  function selectFirstTemplate() {
    const firstTemplate = document.querySelector('.template-item');
    if (firstTemplate) {
      const templateId = parseInt(firstTemplate.dataset.id);
      if (!isNaN(templateId)) {
        loadTemplateData(templateId);
      }
    }
  }

  // Wait for DOM and data to be fully loaded
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', selectFirstTemplate);
  } else {
    selectFirstTemplate();
  }

  const fileInput   = document.getElementById('custom_image');
  const textInput   = document.getElementById('textInput');
  const sizeInput   = document.getElementById('text_size');
  const angleInput  = document.getElementById('skew_angle');
  const alignSelect = document.getElementById('text_alignment');
  const colorInput  = document.getElementById('text_color');
  const posXInput   = document.getElementById('position_x');
  const posYInput   = document.getElementById('position_y');
  const canvasEl    = document.getElementById('canvas');
  const ctx         = canvasEl.getContext('2d');
  const colorPreview = document.getElementById('colorPreview');
  const templateList = document.getElementById('templateList');
  const addTemplateBtn = document.getElementById('addTemplateBtn');
  const geoSelect = document.getElementById('geoSelect');
  const currencySelect = document.getElementById('currencySelect');
  const addGeoBtn = document.getElementById('addGeoBtn');
  const addCurrencyBtn = document.getElementById('addCurrencyBtn');
  const templateName = document.getElementById('templateName');
  const templateNameDisplay = document.getElementById('templateNameDisplay');
  const addTemplateNameBtn = document.getElementById('addTemplateNameBtn');
  const geoListInput = document.getElementById('geo_list');
  const currencyListInput = document.getElementById('currency_list');
  const config = window.adminConfig || {};
  const deleteModal = document.getElementById('deleteModal');
  const confirmDeleteBtn = document.getElementById('confirmDeleteBtn');
  const cancelDeleteBtn = document.getElementById('cancelDeleteBtn');
  const uploadToClientBtn = document.getElementById('uploadToClientBtn');

  let geoList = Array.isArray(config.geo_list) ? [...config.geo_list] : [];
  let currencyList = Array.isArray(config.currency_list) ? [...config.currency_list] : [];
  let countryCurrency = {};
  let selectedTemplateId = null;
  let currentImageUrl = null;
  let templateToDelete = null;

  function renderGeoList() {
    geoSelect.innerHTML = '';
    geoList.forEach(val => {
      const option = document.createElement('option');
      option.value = val;
      option.textContent = val;
      geoSelect.appendChild(option);
    });
    geoListInput.value = JSON.stringify(geoList);
  }

  function renderCurrencyList() {
    currencySelect.innerHTML = '';
    currencyList.forEach(val => {
      const option = document.createElement('option');
      option.value = val;
      option.textContent = val;
      currencySelect.appendChild(option);
    });
    currencyListInput.value = JSON.stringify(currencyList);
  }

  const geoInput = document.getElementById('geoInput');
  const geoSuggestions = document.getElementById('geoSuggestions');
  const currencyInput = document.getElementById('currencyInput');
  const currencySuggestions = document.getElementById('currencySuggestions');

  function updateClientAccessButton(clientAccess) {
    if (clientAccess) {
      uploadToClientBtn.textContent = 'СНЯТЬ С КЛИЕНТА';
      uploadToClientBtn.classList.add('active');
    } else {
      uploadToClientBtn.textContent = 'ЗАЛИТЬ НА КЛИЕНТ';
      uploadToClientBtn.classList.remove('active');
    }
  }

  function loadTemplateData(templateId) {
    const template = window.templates.find(t => t.id === templateId);
    if (!template) return;

    console.log('Template data:', template);
    console.log('Geo list type:', typeof template.geo_list, 'value:', template.geo_list);
    console.log('Currency list type:', typeof template.currency_list, 'value:', template.currency_list);

    selectedTemplateId = templateId;
    document.querySelectorAll('.template-item').forEach(item => {
      item.classList.toggle('selected', item.dataset.id === String(templateId));
    });

    updateClientAccessButton(template.client_access);

    templateName.value = template.template_name;
    templateNameDisplay.textContent = template.template_name;
    document.getElementById('directionSelect').value = template.direction;
    sizeInput.value = template.text_size;
    angleInput.value = template.skew_angle;
    alignSelect.value = template.text_alignment;
    colorInput.value = template.text_color.replace('#', '');
    posXInput.value = template.position_x;
    posYInput.value = template.position_y;

    try {
      if (Array.isArray(template.geo_list)) {
        geoList = template.geo_list.map(item => item.replace(/^"|"$/g, ''));
      } else if (typeof template.geo_list === 'string') {
        const cleanStr = template.geo_list.replace(/[{}]/g, '').trim();
        geoList = cleanStr ? cleanStr.split(',').map(item => item.trim().replace(/^"|"$/g, '')) : [];
      } else {
        geoList = [];
      }

      if (Array.isArray(template.currency_list)) {
        currencyList = template.currency_list;
      } else if (typeof template.currency_list === 'string') {
        const cleanStr = template.currency_list.replace(/[{}]/g, '').trim();
        currencyList = cleanStr ? cleanStr.split(',').map(item => item.trim()) : [];
      } else {
        currencyList = [];
      }

      console.log('Processed geo list:', geoList);
      console.log('Processed currency list:', currencyList);
    } catch (error) {
      console.error('Error processing lists:', error);
      geoList = [];
      currencyList = [];
    }

    renderGeoList();
    renderCurrencyList();
    updateColorPreview();

    if (template.image_url && template.image_url !== 'tmp') {
      console.log('Loading image for template:', template.image_url);
      currentImageUrl = template.image_url;
      loadImage(template.image_url)
        .then(loadedImage => {
          console.log('Image loaded, updating canvas');
          image = loadedImage;
          draw();
        })
        .catch(error => {
          console.error('Failed to load image:', error);
          ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
        });
    } else {
      console.log('No image URL provided for template');
      currentImageUrl = null;
      ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
    }
    rect.x = template.position_x;
    rect.y = template.position_y;
    draw();
  }

  templateList.addEventListener('click', function(e) {
    const deleteBtn = e.target.closest('.delete-template-btn');
    if (deleteBtn) {
      e.stopPropagation();
      templateToDelete = parseInt(deleteBtn.dataset.id);
      if (!isNaN(templateToDelete)) {
        deleteModal.style.display = 'flex';
      }
    } else {
      const templateItem = e.target.closest('.template-item');
      if (!templateItem) return;
      
      const templateId = parseInt(templateItem.dataset.id);
      if (isNaN(templateId)) return;

      loadTemplateData(templateId);
    }
  });

  uploadToClientBtn.addEventListener('click', function() {
    if (!selectedTemplateId) {
      alert('Пожалуйста, выберите шаблон');
      return;
    }

    const template = window.templates.find(t => t.id === selectedTemplateId);
    if (!template) return;

    const newStatus = !template.client_access;
    const action = newStatus ? 'enable_client_access' : 'disable_client_access';

    console.log('Toggling client access:', {
      templateId: selectedTemplateId,
      currentStatus: template.client_access,
      newStatus: newStatus,
      action: action
    });

    fetch('admin.php', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: `action=${action}&template_id=${selectedTemplateId}`
    })
    .then(response => {
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      return response.json();
    })
    .then(data => {
      if (data.success) {
        template.client_access = newStatus;
        updateClientAccessButton(newStatus);
        const templateElement = document.querySelector(`.template-item[data-id="${selectedTemplateId}"]`);
        if (templateElement) {
          templateElement.classList.toggle('client-access', newStatus);
        }
        alert(newStatus ? 'Шаблон доступен клиенту' : 'Шаблон недоступен клиенту');
      } else {
        throw new Error(data.error || 'Unknown error occurred');
      }
    })
    .catch(error => {
      console.error('Error:', error);
      alert('Произошла ошибка при изменении статуса доступа: ' + error.message);
    });
  });

  addTemplateBtn.addEventListener('click', () => {
    selectedTemplateId = null;
    document.querySelectorAll('.template-item').forEach(item => {
        item.classList.remove('selected');
    });

    updateClientAccessButton(false);
    document.getElementById('configForm').reset();
    templateName.value = '';
    templateNameDisplay.textContent = 'Введите название шаблона';
    colorInput.value = '';
    rect.x = 0;
    rect.y = 0;
    geoList = [];
    currencyList = [];
    renderGeoList();
    renderCurrencyList();
    updateColorPreview();

    image = new Image();
    image.crossOrigin = 'anonymous';
    currentImageUrl = null;
    ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
    draw();
    fileInput.value = '';
  });

  addTemplateNameBtn.addEventListener('click', () => {
    const templateNameWrapper = document.querySelector('.template-name-wrapper');
    const templateNameDisplay = document.getElementById('templateNameDisplay');
    const templateName = document.getElementById('templateName');

    templateNameDisplay.style.display = 'none';
    templateName.style.display = 'block';
    templateName.focus();
    addTemplateNameBtn.classList.add('selected');

    if (templateNameDisplay.textContent !== 'Введите название шаблона') {
        templateName.value = templateNameDisplay.textContent;
    }
  });

  templateName.addEventListener('blur', function() {
    const templateNameDisplay = document.getElementById('templateNameDisplay');
    
    if (this.value.trim()) {
        templateNameDisplay.textContent = this.value;
    } else {
        templateNameDisplay.textContent = 'Введите название шаблона';
    }
    this.style.display = 'none';
    templateNameDisplay.style.display = 'flex';
    addTemplateNameBtn.classList.remove('selected');
  });

  templateName.addEventListener('keypress', function(e) {
    if (e.key === 'Enter') {
        this.blur();
    }
  });

  // Add focus/blur handlers for template name input
  templateName.addEventListener('focus', () => {
    addTemplateNameBtn.classList.add('selected');
  });

  templateName.addEventListener('blur', () => {
    if (templateName.style.display === 'none') {
      addTemplateNameBtn.classList.remove('selected');
    }
  });

  addGeoBtn.addEventListener('click', () => {
    geoSelect.style.display = 'none';
    geoInput.style.display = 'block';
    geoInput.value = '';
    geoInput.focus();
    geoSuggestions.style.display = 'none';
    addGeoBtn.classList.add('selected');
  });

  addCurrencyBtn.addEventListener('click', () => {
    currencySelect.style.display = 'none';
    currencyInput.style.display = 'block';
    currencyInput.value = '';
    currencyInput.focus();
    currencySuggestions.style.display = 'none';
    addCurrencyBtn.classList.add('selected');
  });

  document.addEventListener('click', function(e) {
    const geoContainer = document.querySelector('.form-group:has(#geoInput)');
    if (geoInput.style.display === 'block' && 
        !geoContainer.contains(e.target) && 
        e.target !== addGeoBtn) {
      geoInput.style.display = 'none';
      geoSelect.style.display = 'block';
      geoSuggestions.style.display = 'none';
      addGeoBtn.classList.remove('selected');
    }
  });

  document.addEventListener('click', function(e) {
    const currencyContainer = document.querySelector('.form-group:has(#currencyInput)');
    if (currencyInput.style.display === 'block' && 
        !currencyContainer.contains(e.target) && 
        e.target !== addCurrencyBtn) {
      currencyInput.style.display = 'none';
      currencySelect.style.display = 'block';
      currencySuggestions.style.display = 'none';
      addCurrencyBtn.classList.remove('selected');
    }
  });

  // Add event listeners for input focus/blur
  geoInput.addEventListener('focus', () => {
    addGeoBtn.classList.add('selected');
  });

  geoInput.addEventListener('blur', () => {
    if (geoInput.style.display === 'none') {
      addGeoBtn.classList.remove('selected');
    }
  });

  currencyInput.addEventListener('focus', () => {
    addCurrencyBtn.classList.add('selected');
  });

  currencyInput.addEventListener('blur', () => {
    if (currencyInput.style.display === 'none') {
      addCurrencyBtn.classList.remove('selected');
    }
  });

  geoInput.addEventListener('input', function(e) {
    const val = this.value.trim();
    if (!val) {
      geoSuggestions.style.display = 'none';
      return;
    }

    fetch(`admin.php?action=get_countries&search=${encodeURIComponent(val)}`)
      .then(res => res.json())
      .then(data => {
        if (data.length === 0) {
          geoSuggestions.style.display = 'none';
          return;
        }

        data.forEach(item => {
          countryCurrency[item.country] = item.currency;
        });

        const matches = data
          .map(item => item.country)
          .filter(country => !geoList.includes(country));

        if (matches.length === 0) {
          geoSuggestions.style.display = 'none';
          return;
        }

        geoSuggestions.innerHTML = matches.map(
          country => `<div class="autocomplete-suggestion">${country}</div>`
        ).join('');
        geoSuggestions.style.display = 'block';
      })
      .catch(error => {
        console.error('Error fetching countries:', error);
        geoSuggestions.style.display = 'none';
      });
  });

  geoSuggestions.addEventListener('mousedown', function(e) {
    if (!e.target.classList.contains('autocomplete-suggestion')) return;
    const country = e.target.textContent;
    geoList.push(country);
    renderGeoList();
    geoSelect.value = country;
    geoListInput.value = JSON.stringify(geoList);
    
    const currency = countryCurrency[country];
    if (currency && !currencyList.includes(currency)) {
      currencyList.push(currency);
      renderCurrencyList();
      currencySelect.value = currency;
      currencyListInput.value = JSON.stringify(currencyList);
    }
    
    document.getElementById('geo_list').value = JSON.stringify(geoList);
    document.getElementById('currency_list').value = JSON.stringify(currencyList);
    
    geoInput.style.display = 'none';
    geoSuggestions.style.display = 'none';
    geoSelect.style.display = 'block';
  });

  currencyInput.addEventListener('input', function(e) {
    const val = this.value.trim().toUpperCase();
    if (!val) {
      currencySuggestions.style.display = 'none';
      return;
    }

    const currencies = [...new Set(Object.values(countryCurrency))];
    const matches = currencies.filter(
      c => c.startsWith(val) && !currencyList.includes(c)
    );

    if (matches.length === 0) {
      currencySuggestions.style.display = 'none';
      return;
    }

    currencySuggestions.innerHTML = matches.map(
      c => `<div class="autocomplete-suggestion">${c}</div>`
    ).join('');
    currencySuggestions.style.display = 'block';
  });

  function updateColorPreview() {
    let hex = colorInput.value.replace(/[^0-9A-Fa-f]/g, '').toUpperCase().slice(0,6);
    colorInput.value = hex;
    colorPreview.style.backgroundColor = hex ? `#${hex}` : 'transparent';
  }

  colorInput.addEventListener('input', updateColorPreview);
  updateColorPreview();

  let image = new Image();
  image.crossOrigin = 'anonymous';

  function loadImage(url) {
    console.log('Attempting to load image from URL:', url);
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      
      img.onload = () => {
        console.log('Image loaded successfully directly');
        resolve(img);
      };
      
      img.onerror = (error) => {
        console.error('Error loading image directly:', error);
        const proxyUrl = `admin.php?action=get_image&url=${encodeURIComponent(decodeURIComponent(url))}`;
        console.log('Attempting to load through proxy:', proxyUrl);
        
        const proxyImg = new Image();
        proxyImg.crossOrigin = 'anonymous';
        
        proxyImg.onload = () => {
          console.log('Image loaded successfully through proxy');
          resolve(proxyImg);
        };
        
        proxyImg.onerror = (proxyError) => {
          console.error('Error loading image through proxy:', proxyError);
          reject(proxyError);
        };
        
        proxyImg.src = proxyUrl;
      };
      
      img.src = url;
    });
  }

  let rect = {
    x: config.position_x || 0,
    y: config.position_y || 0,
    width: 450,
    height: 100,
    fill: 'rgba(255,0,0,0.7)'
  };

  let isDragging = false;
  let dragOffset = { x: 0, y: 0 };

  function getScaleOffsets() {
    const cw    = canvasEl.width;
    const ch    = canvasEl.height;
    const scale = Math.min(cw / image.width, ch / image.height);
    const w     = image.width * scale;
    const h     = image.height * scale;
    return { scale, offsetX: (cw - w) / 2, offsetY: (ch - h) / 2 };
  }

  function draw() {
    if (!image || !image.complete || !image.width) {
      console.log('Image not ready for drawing');
      return;
    }
    console.log('Drawing image');
    ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
    const { scale, offsetX, offsetY } = getScaleOffsets();
    ctx.drawImage(image, offsetX, offsetY, image.width * scale, image.height * scale);

    let angle = parseFloat(angleInput.value);
    if (isNaN(angle)) {
      angle = (typeof config.skew_angle === 'number' ? config.skew_angle : 0);
    }
    const radians  = angle * Math.PI / 180;
    const skewValue = Math.tan(radians);
    const centerX  = offsetX + rect.x * scale;
    const centerY  = offsetY + rect.y * scale;

    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.transform(1, 0, skewValue, 1, 0, 0);
    ctx.rotate(-radians);
    ctx.fillStyle = rect.fill;
    ctx.fillRect(-rect.width/2 * scale, -rect.height/2 * scale, rect.width * scale, rect.height * scale);
    ctx.restore();

    const text = (textInput.value.trim() || '').toUpperCase();
    if (text) {
      ctx.save();
      ctx.translate(centerX, centerY);
      ctx.transform(1, 0, skewValue, 1, 0, 0);
      ctx.rotate(-radians);
      ctx.font         = `900 italic ${(parseInt(sizeInput.value, 10) || config.text_size || 45) * scale}px Inter`;
      ctx.fillStyle    = '#' + colorInput.value.trim();
      ctx.textAlign    = alignSelect.value;
      ctx.textBaseline = 'middle';

      let textX;
      if (alignSelect.value === 'left') {
        textX = -rect.width/2 * scale;
      } else if (alignSelect.value === 'right') {
        textX = rect.width/2 * scale;
      } else {
        textX = 0;
      }
      ctx.fillText(text, textX, 0);
      ctx.restore();
    }
  }

  function toCanvasCoords(e) {
    const rectCanvas = canvasEl.getBoundingClientRect();
    return {
      x: (e.clientX - rectCanvas.left),
      y: (e.clientY - rectCanvas.top)
    };
  }

  canvasEl.addEventListener('mousedown', e => {
    const { scale, offsetX, offsetY } = getScaleOffsets();
    const m = toCanvasCoords(e);
    const imgX = (m.x - offsetX) / scale;
    const imgY = (m.y - offsetY) / scale;
    if (imgX >= rect.x - rect.width/2 && imgX <= rect.x + rect.width/2 &&
        imgY >= rect.y - rect.height/2 && imgY <= rect.y + rect.height/2) {
      isDragging = true;
      dragOffset.x = imgX - rect.x;
      dragOffset.y = imgY - rect.y;
    }
  });

  window.addEventListener('mousemove', e => {
    if (!isDragging) return;
    const { scale, offsetX, offsetY } = getScaleOffsets();
    const m = toCanvasCoords(e);
    const imgX = (m.x - offsetX) / scale;
    const imgY = (m.y - offsetY) / scale;

    rect.x = imgX - dragOffset.x;
    rect.y = imgY - dragOffset.y;
    posXInput.value = Math.round(rect.x);
    posYInput.value = Math.round(rect.y);
    draw();
  });

  window.addEventListener('mouseup', () => {
    isDragging = false;
  });

  image.onload = () => {
    console.log('Image loaded successfully');
    posXInput.value = rect.x;
    posYInput.value = rect.y;
    if (!angleInput.value) angleInput.value = config.skew_angle || 0;
    requestAnimationFrame(draw);
  };

  image.onerror = (e) => {
    console.error('Error loading image:', e);
  };

  fileInput.addEventListener('change', () => {
    const f = fileInput.files[0];
    if (!f) {
      console.log('No file selected');
      return;
    }
    console.log('File selected:', f.name, f.type, f.size);
    
    const reader = new FileReader();
    reader.onload = e => { 
      console.log('File read successfully');
      image.src = e.target.result;
      rect.x = 500;
      rect.y = 500;
      posXInput.value = 500;
      posYInput.value = 500;
      draw();
      setTimeout(draw, 100);
    };
    reader.onerror = e => {
      console.error('Error reading file:', e);
    };
    reader.readAsDataURL(f);
  });

  [textInput, sizeInput, angleInput, alignSelect, colorInput,
   posXInput, posYInput]
    .forEach(el => el.addEventListener('input', () => {
      rect.x      = parseInt(posXInput.value, 10) || rect.x;
      rect.y      = parseInt(posYInput.value, 10) || rect.y;
      draw();
    }));

  document.getElementById('configForm').addEventListener('submit', function(e) {
    e.preventDefault();
    
    console.log('Form submission started');
    console.log('Selected template ID:', selectedTemplateId);
    console.log('Current image URL:', currentImageUrl);
    console.log('File input files:', fileInput.files);
    console.log('Geo list:', geoList);
    console.log('Currency list:', currencyList);
    
    const isNewTemplate = !selectedTemplateId;
    const hasNewImage = fileInput.files.length > 0;
    const hasCurrentImage = !!currentImageUrl && currentImageUrl !== 'tmp';
    
    console.log('Is new template:', isNewTemplate);
    console.log('Has new image:', hasNewImage);
    console.log('Has current image:', hasCurrentImage);
    
    if (isNewTemplate && !hasNewImage) {
        console.log('Validation failed: New template requires image');
        alert('Пожалуйста, загрузите изображение');
        return;
    }

    if (!templateName.value.trim()) {
        console.log('Validation failed: Template name required');
        alert('Пожалуйста, введите название шаблона');
        return;
    }

    const formData = new FormData(this);
    
    if (selectedTemplateId) {
        console.log('Adding template_id to form data:', selectedTemplateId);
        formData.append('template_id', selectedTemplateId);
        
        if (!hasNewImage && hasCurrentImage) {
            console.log('Adding current image URL to form data:', currentImageUrl);
            formData.append('current_image_url', currentImageUrl);
            
            formData.delete('custom_image');
        }
    }

    formData.set('geo_list', JSON.stringify(geoList));
    formData.set('currency_list', JSON.stringify(currencyList));
    
    console.log('FormData contents:');
    for (let pair of formData.entries()) {
        console.log(pair[0] + ': ' + (pair[1] instanceof File ? pair[1].name : pair[1]));
    }
    
    fetch('admin.php', {
        method: 'POST',
        body: formData
    })
    .then(response => {
        if (!response.ok) {
            return response.text().then(text => {
                console.error('Server response:', text);
                throw new Error(`HTTP error! status: ${response.status}, response: ${text}`);
            });
        }
        return response.json();
    })
    .then(data => {
        console.log('Server response:', data);
        if (data.success) {
            alert(selectedTemplateId ? 'Шаблон успешно обновлен!' : 'Шаблон успешно сохранен!');
            
            if (data.id) {
                sessionStorage.setItem('selectedTemplateId', data.id);
            }
            
            window.location.reload();
        } else {
            alert('Ошибка: ' + data.error);
        }
    })
    .catch(error => {
        console.error('Error:', error);
        alert('Произошла ошибка при сохранении шаблона: ' + error.message);
    });
  });

  confirmDeleteBtn.addEventListener('click', function() {
    if (!templateToDelete) return;

    fetch('admin.php', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: `action=delete_template&template_id=${templateToDelete}`
    })
    .then(response => {
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      return response.json();
    })
    .then(data => {
      if (data.success) {
        alert('Шаблон успешно удален!');
        window.location.reload();
      } else {
        throw new Error(data.error || 'Unknown error occurred');
      }
    })
    .catch(error => {
      console.error('Error:', error);
      alert('Произошла ошибка при удалении шаблона: ' + error.message);
    });
  });

  cancelDeleteBtn.addEventListener('click', function() {
    deleteModal.style.display = 'none';
    templateToDelete = null;
  });

  deleteModal.addEventListener('click', function(e) {
    if (e.target === deleteModal) {
      deleteModal.style.display = 'none';
      templateToDelete = null;
    }
  });
})();