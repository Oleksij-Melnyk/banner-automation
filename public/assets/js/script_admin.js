//import '../css/admin.css'
(function() {
  let currentImageUrl = null;
  window.currentImageUrl = currentImageUrl;
  let image = new Image();
  image.crossOrigin = 'anonymous';
  
  // Video-related variables
  const previewVideo = document.getElementById('previewVideo');
  const playPauseBtn = document.getElementById('playPauseBtn');
  let isRendering = false;
  let rafId = null;
  let currentVideoUrl = null;

  let rect = {
    x: 0,
    y: 0,
    width: 450,
    height: 100,
    fill: 'rgba(255,0,0,0.7)'
  };

  let geoList = [];
  let currencyList = [];
  let countryCurrency = {};
  let selectedTemplateId = null;
  let templateToDelete = null;
  let currentImageIndex = 0;
  let isDragging = false;
  let dragOffset = { x: 0, y: 0 };
  let imageDeleteGeo = null;
  let imageDeleteCurrency = null;

  const fileInput = document.getElementById('custom_image');
  const textInput = document.getElementById('textInput');
  const sizeInput = document.getElementById('text_size');
  const angleInput = document.getElementById('skew_angle');
  const alignSelect = document.getElementById('text_alignment');
  const colorInput = document.getElementById('text_color');
  const posXInput = document.getElementById('position_x');
  const posYInput = document.getElementById('position_y');
  const canvasEl = document.getElementById('canvas');
  const ctx = canvasEl ? canvasEl.getContext('2d') : null;
  const colorPreview = document.getElementById('colorPreview');
  const templateList = document.getElementById('templateList');
  const addTemplateBtn = document.getElementById('addTemplateBtn');
  const geoSelect = document.getElementById('geoSelect');
  const geoSelectDisplay = document.getElementById('geoSelectDisplay');
  const geoSelectOptions = document.getElementById('geoSelectOptions');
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

  if (Array.isArray(config.geo_list)) {
    geoList = [...config.geo_list];
  }
  if (Array.isArray(config.currency_list)) {
    currencyList = [...config.currency_list];
  }

  if (geoSelectDisplay && geoSelectOptions) {
    geoSelectDisplay.addEventListener('click', function(e) {
      e.stopPropagation();
      geoSelectOptions.classList.toggle('select-hide');
      if (!geoSelectOptions.classList.contains('select-hide')) {
        geoSelectDisplay.classList.add('active');
        const items = geoSelectOptions.querySelectorAll('.select-item');
        items.forEach(item => {
          if (geoSelect && geoSelect.value === item.dataset.value) {
            item.classList.add('selected-geo');
          } else {
            item.classList.remove('selected-geo');
          }
        });
      } else {
        geoSelectDisplay.classList.remove('active');
      }
    });

    document.addEventListener('click', function(e) {
      if (!geoSelectDisplay.contains(e.target) && !geoSelectOptions.contains(e.target)) {
        geoSelectOptions.classList.add('select-hide');
        geoSelectDisplay.classList.remove('active');
      }
    });

    geoSelectOptions.addEventListener('click', function(e) {
      const selectItem = e.target.closest('.select-item');
      if (!selectItem) return;

      const value = selectItem.dataset.value;
      if (geoSelect) geoSelect.value = value;
      geoSelectDisplay.textContent = value;
      geoSelectOptions.classList.add('select-hide');

      const items = geoSelectOptions.querySelectorAll('.select-item');
      items.forEach(item => {
        if (geoSelect && geoSelect.value === item.dataset.value) {
          item.classList.add('selected-geo');
        } else {
          item.classList.remove('selected-geo');
        }
      });

      if (geoSelect) {
        const event = new Event('change');
        geoSelect.dispatchEvent(event);
      }
    });
  }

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
  function restoreTemplateState() {
    const lastTemplateId = sessionStorage.getItem('selectedTemplateId');
    const lastImageIndex = sessionStorage.getItem('selectedImageIndex');
    
    if (lastTemplateId && window.templates && Array.isArray(window.templates)) {
      const templateId = parseInt(lastTemplateId, 10);
      const templateExists = window.templates.some(t => t.id === templateId);
      
      if (templateExists) {
        loadTemplateData(templateId);
        
        if (lastImageIndex !== null) {
          const imageIndex = parseInt(lastImageIndex, 10);
          const template = window.templates.find(t => t.id === templateId);
          if (template && template.images && template.images.length > imageIndex) {
            setTimeout(() => {
              navigateToImage(imageIndex);
            }, 200);
          }
        }
        return;
      }
    }
    selectFirstTemplate();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      setTimeout(restoreTemplateState, 100);
    });
  } else {
    if (window.templates && Array.isArray(window.templates)) {
      restoreTemplateState();
    } else {
      setTimeout(restoreTemplateState, 100);
    }
  }

  function renderGeoList() {
    if (!geoSelectOptions) return;
    
    geoSelectOptions.innerHTML = '';
    geoList.forEach(val => {
      const div = document.createElement('div');
      div.className = 'select-item';
      div.dataset.value = val;
      div.innerHTML = `
        <span>${val}</span>
        <button type="button" class="clear-geo-btn">
          <img src="assets/images/clear.svg" alt="clear">
        </button>
      `;
      if (geoSelect && geoSelect.value === val) {
        div.classList.add('selected-geo');
      }
      geoSelectOptions.appendChild(div);
    });
    
    if (geoListInput) {
      geoListInput.value = JSON.stringify(geoList);
    }
    
    if (geoSelectDisplay) {
      if (geoSelect && geoSelect.value) {
        geoSelectDisplay.textContent = geoSelect.value;
      } else {
        geoSelectDisplay.textContent = 'Выберите гео';
      }
    }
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
    sessionStorage.setItem('selectedTemplateId', templateId);
    const template = window.templates.find(t => t.id === templateId);
    if (!template) return;
    selectedTemplateId = templateId;
    document.querySelectorAll('.template-item').forEach(item => {
      item.classList.toggle('selected', item.dataset.id === String(templateId));
    });

    updateClientAccessButton(template.client_access);

    templateName.value = template.template_name;
    templateNameDisplay.textContent = template.template_name;
    document.getElementById('directionSelect').value = template.direction;

    if (typeof template.images === 'string') {
      try {
        const outerStr = template.images.replace(/^{|}$/g, '');
        const items = outerStr.split('","').map(item => {
          const cleanItem = item
            .replace(/^"|"$/g, '')
            .replace(/\\"/g, '"')
            .replace(/\s*:\s*/g, ':')
            .replace(/\s*,\s*/g, ',');
          return JSON.parse(cleanItem);
        });
        template.images = items;
      } catch (e) {
        template.images = [];
      }
    }

    geoList = template.geo_list || [];
    currencyList = template.currency_list || [];
    renderGeoList();
    renderCurrencyList();

    const currentGeo = geoSelect.value;
    const currentCurrency = currencySelect.value;
    let initialImageIndex = 0;

    if (template.images && Array.isArray(template.images) && template.images.length > 0) {
      const matchingImageIndex = template.images.findIndex(img =>
        img.geo === currentGeo && img.currency === currentCurrency
      );
      if (matchingImageIndex !== -1) {
        initialImageIndex = matchingImageIndex;
      }
    }
    currentImageIndex = initialImageIndex;

    renderImageNavigationButtons(template.images, currentImageIndex);
    displayImageSettings(template.images[currentImageIndex] || null);
    
    // Save current image index
    sessionStorage.setItem('selectedImageIndex', currentImageIndex);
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
      
      const templateId = templateItem.dataset.id;
      
      if (templateId === 'new') {
        // Обрабатываем новый шаблон
        selectedTemplateId = null;
        document.querySelectorAll('.template-item').forEach(item => {
          item.classList.toggle('selected', item === templateItem);
        });
        
        updateClientAccessButton(false);
        document.getElementById('configForm').reset();
        templateName.value = templateItem.dataset.name;
        templateNameDisplay.textContent = templateItem.dataset.name;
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
        canvasEl.style.backgroundImage = 'none';
        draw();
        fileInput.value = '';

        // Очищаем цифры под канвасом
        const imageNavButtonsContainer = document.querySelector('.image-nav-buttons');
        if (imageNavButtonsContainer) imageNavButtonsContainer.innerHTML = '';

        // Сбрасываем дропдауны
        if (geoSelect) geoSelect.value = '';
        if (geoSelectDisplay) geoSelectDisplay.textContent = 'Выберите гео';
        if (currencySelect) currencySelect.value = '';

        // Загружаем все валюты для подсказок
        loadAllCurrencies();
      } else {
        // Обрабатываем существующий шаблон
        const numericId = parseInt(templateId);
        if (isNaN(numericId)) return;
        loadTemplateData(numericId);
      }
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

    // Создаем новый элемент в списке шаблонов
    const existingTemplates = templateList.querySelectorAll('.template-item');
    const newTemplateNumber = existingTemplates.length + 1;
    
    const newTemplateItem = document.createElement('div');
    newTemplateItem.className = 'template-item selected';
    newTemplateItem.dataset.id = 'new';
    newTemplateItem.dataset.name = `Шаблон ${newTemplateNumber}`;
    newTemplateItem.innerHTML = `
      <span>Шаблон ${newTemplateNumber}</span>
      <button class="delete-template-btn" data-id="new" type="button">
        <img src="assets/images/bin.svg" alt="delete" style="width: 24px; height: 24px;">
      </button>
    `;
    
    // Добавляем новый элемент в начало списка
    templateList.insertBefore(newTemplateItem, templateList.firstChild);

    updateClientAccessButton(false);
    document.getElementById('configForm').reset();
    templateName.value = `Шаблон ${newTemplateNumber}`;
    templateNameDisplay.textContent = `Шаблон ${newTemplateNumber}`;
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
    canvasEl.style.backgroundImage = 'none';
    draw();
    fileInput.value = '';

    // Очищаем цифры под канвасом
    const imageNavButtonsContainer = document.querySelector('.image-nav-buttons');
    if (imageNavButtonsContainer) imageNavButtonsContainer.innerHTML = '';

    // Сбрасываем дропдауны
    if (geoSelect) geoSelect.value = '';
    if (geoSelectDisplay) geoSelectDisplay.textContent = 'Выберите гео';
    if (currencySelect) currencySelect.value = '';

    // Загружаем все валюты для подсказок
    loadAllCurrencies();
  });

  addTemplateNameBtn.addEventListener('click', () => {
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
        
        // Обновляем название в списке шаблонов, если это новый шаблон
        const selectedTemplateItem = document.querySelector('.template-item.selected');
        if (selectedTemplateItem && selectedTemplateItem.dataset.id === 'new') {
          selectedTemplateItem.dataset.name = this.value.trim();
          selectedTemplateItem.querySelector('span').textContent = this.value.trim();
        }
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
    // Hide dropdown and show input
    const customSelect = geoSelectDisplay.closest('.custom-select');
    if (customSelect) customSelect.classList.add('hidden');
    if (geoSelectOptions) geoSelectOptions.classList.add('select-hide');
    const inputWithButton = document.querySelector('.input-with-button');
    if (inputWithButton) {
      inputWithButton.style.display = 'block';
    }
    if (geoInput) {
      geoInput.style.display = 'block';
      geoInput.value = '';
      geoInput.focus();
    }
    const geoDoneBtn = document.getElementById('geoDoneBtn');
    if (geoDoneBtn) {
      geoDoneBtn.style.display = 'block';
    }
    if (geoSuggestions) {
      geoSuggestions.style.display = 'none';
    }
    addGeoBtn.classList.add('selected');
  });

  // Add click handler for the done button
  const geoDoneBtn = document.getElementById('geoDoneBtn');
  if (geoDoneBtn) {
    geoDoneBtn.addEventListener('click', () => {
      if (!geoInput) return;
      const newGeo = geoInput.value.trim().toUpperCase();
      if (!newGeo) return;

      if (geoList.includes(newGeo)) {
        // Просто выбираем существующее гео, как из дропдауна
        if (geoSelect) geoSelect.value = newGeo;
        if (geoSelectDisplay) {
          geoSelectDisplay.textContent = newGeo;
          geoSelectDisplay.classList.remove('hidden');
        }
        // Если есть валюта для этого гео — выставляем её
        const currency = countryCurrency[newGeo];
        if (currency && currencySelect) {
          currencySelect.value = currency;
        }
      } else {
        // Добавляем как кастомное гео
        geoList.push(newGeo);
        renderGeoList();
        if (geoSelect) geoSelect.value = newGeo;
        if (geoSelectDisplay) {
          geoSelectDisplay.textContent = newGeo;
          geoSelectDisplay.classList.remove('hidden');
        }
        // Если есть валюта для этого гео — добавляем в список и выставляем
        const currency = countryCurrency[newGeo];
        if (currency && !currencyList.includes(currency)) {
          currencyList.push(currency);
          renderCurrencyList();
          if (currencySelect) currencySelect.value = currency;
        }
      }

      // Hide input and show dropdown
      geoInput.style.display = 'none';
      geoDoneBtn.style.display = 'none';
      const inputWithButton = document.querySelector('.input-with-button');
      if (inputWithButton) {
        inputWithButton.style.display = 'none';
      }
      const customSelect = document.querySelector('.custom-select');
      if (customSelect) customSelect.classList.remove('hidden');
      if (geoSuggestions) {
        geoSuggestions.style.display = 'none';
      }
      addGeoBtn.classList.remove('selected');
      // --- Программно вызываем change для geoSelect и currencySelect ---
      if (geoSelect) {
        geoSelect.dispatchEvent(new Event('change'));
      }
      if (currencySelect) {
        currencySelect.dispatchEvent(new Event('change'));
      }
    });
  }

  // Add click handlers for suggestions
  if (geoSuggestions) {
    geoSuggestions.addEventListener('mousedown', function(e) {
      if (!e.target.classList.contains('autocomplete-suggestion')) return;
      const country = e.target.textContent;
      
      // Add new geo to the list if it doesn't exist
      if (!geoList.includes(country)) {
        geoList.push(country);
        renderGeoList();
      }

      // Select the new geo in the dropdown
      if (geoSelect) geoSelect.value = country;
      if (geoSelectDisplay) {
        geoSelectDisplay.textContent = country;
        geoSelectDisplay.classList.remove('hidden');
      }
      
      const currency = countryCurrency[country];
      if (currency && !currencyList.includes(currency)) {
        currencyList.push(currency);
        renderCurrencyList();
        if (currencySelect) currencySelect.value = currency;
      }
      
      // Hide input and show dropdown
      if (geoInput) geoInput.style.display = 'none';
      geoSuggestions.style.display = 'none';
      const inputWithButton = document.querySelector('.input-with-button');
      if (inputWithButton) {
        inputWithButton.style.display = 'none';
      }
      const customSelect = document.querySelector('.custom-select');
      if (customSelect) customSelect.classList.remove('hidden');
      addGeoBtn.classList.remove('selected');
      // --- Программно вызываем change для geoSelect и currencySelect ---
      if (geoSelect) {
        geoSelect.dispatchEvent(new Event('change'));
      }
      if (currencySelect) {
        currencySelect.dispatchEvent(new Event('change'));
      }
    });
  }

  // Add document click handler to close input when clicking outside
  document.addEventListener('click', function(e) {
    const geoContainer = document.querySelector('.form-group:has(#geoInput)');
    if (geoInput && geoInput.style.display === 'block' && 
        !geoContainer.contains(e.target) && 
        e.target !== addGeoBtn) {
      // Hide input and show dropdown
      geoInput.style.display = 'none';
      const geoDoneBtn = document.getElementById('geoDoneBtn');
      if (geoDoneBtn) geoDoneBtn.style.display = 'none';
      const inputWithButton = document.querySelector('.input-with-button');
      if (inputWithButton) inputWithButton.style.display = 'none';
      const customSelect = document.querySelector('.custom-select');
      if (customSelect) customSelect.classList.remove('hidden');
      if (geoSuggestions) {
        geoSuggestions.style.display = 'none';
      }
      addGeoBtn.classList.remove('selected');
    }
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
          countryCurrency[item.country_code] = item.currency;
        });

        const matches = data
          .map(item => item.country_code)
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

  currencyInput.addEventListener('input', function(e) {
    const val = this.value.trim().toUpperCase();
    if (!val) {
      currencySuggestions.style.display = 'none';
      return;
    }

    // Fetch currencies from database
    fetch(`admin.php?action=get_currencies&search=${encodeURIComponent(val)}`)
      .then(res => res.json())
      .then(data => {
        if (data.length === 0) {
          currencySuggestions.style.display = 'none';
          return;
        }

        const matches = data
          .map(item => item.currency)
          .filter(currency => !currencyList.includes(currency));

        if (matches.length === 0) {
          currencySuggestions.style.display = 'none';
          return;
        }

        currencySuggestions.innerHTML = matches.map(
          currency => `<div class="autocomplete-suggestion">${currency}</div>`
        ).join('');
        currencySuggestions.style.display = 'block';
      })
      .catch(error => {
        console.error('Error fetching currencies:', error);
        currencySuggestions.style.display = 'none';
      });
  });

  // Add keyboard navigation for suggestions
  geoInput.addEventListener('keydown', function(e) {
    const suggestions = geoSuggestions.querySelectorAll('.autocomplete-suggestion');
    const current = geoSuggestions.querySelector('.autocomplete-suggestion.selected');
    let next;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!current) {
        next = suggestions[0];
      } else {
        const currentIndex = Array.from(suggestions).indexOf(current);
        next = suggestions[currentIndex + 1];
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (current) {
        const currentIndex = Array.from(suggestions).indexOf(current);
        next = suggestions[currentIndex - 1];
      }
    } else if (e.key === 'Enter' && current) {
      e.preventDefault();
      current.click();
      return;
    } else if (e.key === 'Escape') {
      e.preventDefault();
      geoInput.style.display = 'none';
      geoSuggestions.style.display = 'none';
      geoSelect.style.display = 'block';
      return;
    }

    if (next) {
      if (current) current.classList.remove('selected');
      next.classList.add('selected');
      next.scrollIntoView({ block: 'nearest' });
    }
  });

  currencyInput.addEventListener('keydown', function(e) {
    const suggestions = currencySuggestions.querySelectorAll('.autocomplete-suggestion');
    const current = currencySuggestions.querySelector('.autocomplete-suggestion.selected');
    let next;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!current) {
        next = suggestions[0];
      } else {
        const currentIndex = Array.from(suggestions).indexOf(current);
        next = suggestions[currentIndex + 1];
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (current) {
        const currentIndex = Array.from(suggestions).indexOf(current);
        next = suggestions[currentIndex - 1];
      }
    } else if (e.key === 'Enter' && current) {
      e.preventDefault();
      current.click();
      return;
    } else if (e.key === 'Escape') {
      e.preventDefault();
      currencyInput.style.display = 'none';
      currencySuggestions.style.display = 'none';
      currencySelect.style.display = 'block';
      return;
    }

    if (next) {
      if (current) current.classList.remove('selected');
      next.classList.add('selected');
      next.scrollIntoView({ block: 'nearest' });
    }
  });

  function updateColorPreview() {
    let hex = colorInput.value.replace(/[^0-9A-Fa-f]/g, '').toUpperCase().slice(0,6);
    colorInput.value = hex;
    colorPreview.style.backgroundColor = hex ? `#${hex}` : 'transparent';
  }

  colorInput.addEventListener('input', updateColorPreview);
  updateColorPreview();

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
      return;
    }
    ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
    
    // Если есть фоновое изображение, рисуем его
    if (canvasEl.style.backgroundImage && canvasEl.style.backgroundImage !== 'none') {
      const { scale, offsetX, offsetY } = getScaleOffsets();    
      const bgImage = new Image();
      bgImage.src = canvasEl.style.backgroundImage.slice(4, -1).replace(/"/g, "");
      bgImage.onload = () => {
        ctx.drawImage(bgImage, offsetX, offsetY, image.width * scale, image.height * scale);
        drawTextAndRect();
      };
    } else {
      drawTextAndRect();
    }
  }

  function drawTextAndRect() {
    const { scale, offsetX, offsetY } = getScaleOffsets();
    
    let angle = parseFloat(angleInput.value);
    if (isNaN(angle)) {
      angle = (typeof config.skew_angle === 'number' ? config.skew_angle : 0);
    }
    const radians = angle * Math.PI / 180;
    const skewValue = Math.tan(radians);
    const centerX = offsetX + rect.x * scale;
    const centerY = offsetY + rect.y * scale;
    // Рисуем прямоугольник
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
      ctx.font = `900 italic ${(parseInt(sizeInput.value, 10) || config.text_size || 45) * scale}px Inter`;
      ctx.fillStyle = '#' + colorInput.value.trim();
      ctx.textAlign = alignSelect.value;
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

  // Video functions
  function getContainDrawParams(mediaWidth, mediaHeight, canvasWidth, canvasHeight) {
    const mediaAspect = mediaWidth / mediaHeight;
    const canvasAspect = canvasWidth / canvasHeight;
    let drawWidth, drawHeight;
    if (mediaAspect > canvasAspect) {
      drawWidth = canvasWidth;
      drawHeight = canvasWidth / mediaAspect;
    } else {
      drawHeight = canvasHeight;
      drawWidth = canvasHeight * mediaAspect;
    }
    const dx = (canvasWidth - drawWidth) / 2;
    const dy = (canvasHeight - drawHeight) / 2;
    return { dx, dy, drawWidth, drawHeight };
  }

  function renderFrame() {
    if (!previewVideo || !currentVideoUrl) return;
    if (!isRendering) return;
    ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
    if (previewVideo.readyState >= 2) {
      const { dx, dy, drawWidth, drawHeight } = getContainDrawParams(previewVideo.videoWidth || 400, previewVideo.videoHeight || 400, canvasEl.width, canvasEl.height);
      canvasEl.style.backgroundImage = '';
      try {
        ctx.drawImage(previewVideo, dx, dy, drawWidth, drawHeight);
      } catch (e) {
        // ignore draw issues
      }
    }
    drawOverlay();
    rafId = requestAnimationFrame(renderFrame);
  }

  function startRendering() {
    if (isRendering) return;
    isRendering = true;
    rafId = requestAnimationFrame(renderFrame);
  }

  function stopRendering() {
    isRendering = false;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = null;
  }

  function setPlayButtonLabel(isPlaying) {
    const img = playPauseBtn?.querySelector('img');
    if (!img) return;
    // Меняем иконку в зависимости от состояния
    img.src = isPlaying ? 'assets/images/pause.svg' : 'assets/images/play_arrow.svg';
    img.alt = isPlaying ? 'Pause' : 'Play';
  }

  function prepareVideo(videoUrl) {
    stopRendering();
    if (!previewVideo || !videoUrl) {
      if (playPauseBtn) playPauseBtn.style.display = 'none';
      currentVideoUrl = null;
      return;
    }
    try { previewVideo.pause(); } catch(e) {}
    previewVideo.src = videoUrl;
    previewVideo.currentTime = 0;
    currentVideoUrl = videoUrl;
    if (playPauseBtn) playPauseBtn.style.display = 'block';
    setPlayButtonLabel(false);
  }

  function drawOverlay() {
    // рисуем только рамку и текст поверх текущего фона/кадра
    const { scale, offsetX, offsetY } = getScaleOffsets();
    const centerX = offsetX + rect.x * scale;
    const centerY = offsetY + rect.y * scale;
    
    let angle = parseFloat(angleInput.value);
    if (isNaN(angle)) {
      angle = 0;
    }
    const radians = angle * Math.PI / 180;
    const skewValue = Math.tan(radians);
    
    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.transform(1, 0, skewValue, 1, 0, 0);
    ctx.rotate(-radians);
    ctx.fillStyle = rect.fill;
    ctx.fillRect(-rect.width/2 * scale, -rect.height/2 * scale, rect.width * scale, rect.height * scale);
    ctx.restore();

    const text = (textInput.value.trim() || '').toUpperCase();
    if (!text) return;
    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.transform(1, 0, skewValue, 1, 0, 0);
    ctx.rotate(-radians);
    let textColor = colorInput.value || '#000000';
    if (textColor && !textColor.startsWith('#')) textColor = '#' + textColor;
    let fontSize = parseInt(sizeInput.value, 10) || 45;
    if (text.length > 6) fontSize = fontSize - 2 * (text.length - 6);
    if (fontSize < 10) fontSize = 10;
    ctx.font = `900 italic ${fontSize * scale}px Inter`;
    ctx.fillStyle = textColor;
    ctx.textAlign = alignSelect.value;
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
    posXInput.value = rect.x;
    posYInput.value = rect.y;
    if (!angleInput.value) angleInput.value = config.skew_angle || 0;
    requestAnimationFrame(draw);
  };

  fileInput.addEventListener('change', () => {
    const f = fileInput.files[0];
    if (!f) {
      return;
    }
    
    // Останавливаем проигрывание видео при загрузке нового файла
    stopRendering();
    if (previewVideo) {
      try { previewVideo.pause(); } catch(e) {}
    }
    if (playPauseBtn) {
      playPauseBtn.style.display = 'none';
    }
    
    // Сохраняем текущие координаты, если они есть
    const prevX = rect.x;
    const prevY = rect.y;

    const reader = new FileReader();
    reader.onload = e => { 
      const originalImageUrl = e.target.result;
      
      // Создаем временный canvas для изменения размера картинки до 1000x1000
      const tempCanvas = document.createElement('canvas');
      tempCanvas.width = 1000;
      tempCanvas.height = 1000;
      const tempCtx = tempCanvas.getContext('2d');
      
      const img = new Image();
      img.onload = () => {
        // Очищаем canvas
        tempCtx.clearRect(0, 0, 1000, 1000);
        
        // Вычисляем размеры для центрирования картинки
        const scale = Math.min(1000 / img.width, 1000 / img.height);
        const scaledWidth = img.width * scale;
        const scaledHeight = img.height * scale;
        const offsetX = (1000 - scaledWidth) / 2;
        const offsetY = (1000 - scaledHeight) / 2;
        
        // Рисуем картинку в центре canvas 1000x1000
        tempCtx.drawImage(img, offsetX, offsetY, scaledWidth, scaledHeight);
        
        // Получаем URL измененной картинки
        const resizedImageUrl = tempCanvas.toDataURL('image/png');
        
        // Устанавливаем измененную картинку
        image.src = resizedImageUrl;
        canvasEl.style.backgroundImage = `url(${resizedImageUrl})`;
        canvasEl.style.backgroundSize = 'contain';
        canvasEl.style.backgroundPosition = 'center';
        canvasEl.style.backgroundRepeat = 'no-repeat';
        
        // Если были координаты — сохраняем их, иначе по центру
        rect.x = (typeof prevX === 'number' && !isNaN(prevX)) ? prevX : 500;
        rect.y = (typeof prevY === 'number' && !isNaN(prevY)) ? prevY : 500;
        posXInput.value = rect.x;
        posYInput.value = rect.y;
        draw();
        setTimeout(draw, 100);
      };
      img.src = originalImageUrl;
    };
    reader.readAsDataURL(f);
  });

  [textInput, sizeInput, angleInput, alignSelect, colorInput,
   posXInput, posYInput]
    .forEach(el => el.addEventListener('input', () => {
      rect.x      = parseInt(posXInput.value, 10) || rect.x;
      rect.y      = parseInt(posYInput.value, 10) || rect.y;
      if (isRendering) {
        // при проигрывании — просто перерисуем следующий кадр с новым текстом
        // overlay обновится в рендер-цикле
      } else {
        draw();
      }
    }));

  // Play/Pause button handler
  if (playPauseBtn) {
    playPauseBtn.addEventListener('click', async () => {
      if (!currentVideoUrl || !previewVideo) return;
      if (previewVideo.paused || previewVideo.ended) {
        // начать проигрывание
        canvasEl.style.backgroundImage = '';
        try {
          await previewVideo.play();
          startRendering();
          setPlayButtonLabel(true);
        } catch (e) {
          console.error('Cannot play video:', e);
        }
      } else {
        // пауза
        try { previewVideo.pause(); } catch(e) {}
        stopRendering();
        // Восстанавливаем фоновое изображение
        if (currentImageUrl && currentImageUrl !== 'tmp') {
          canvasEl.style.backgroundImage = `url(${currentImageUrl})`;
          canvasEl.style.backgroundSize = 'contain';
          canvasEl.style.backgroundPosition = 'center';
          canvasEl.style.backgroundRepeat = 'no-repeat';
        }
        draw();
        setPlayButtonLabel(false);
      }
    });

    // При завершении видео — вернуть кнопку в состояние Play
    if (previewVideo) {
      previewVideo.addEventListener('ended', () => {
        stopRendering();
        // Восстанавливаем фоновое изображение
        if (currentImageUrl && currentImageUrl !== 'tmp') {
          canvasEl.style.backgroundImage = `url(${currentImageUrl})`;
          canvasEl.style.backgroundSize = 'contain';
          canvasEl.style.backgroundPosition = 'center';
          canvasEl.style.backgroundRepeat = 'no-repeat';
        }
        draw();
        setPlayButtonLabel(false);
      });
    }
  }

  document.getElementById('configForm').addEventListener('submit', function(e) {
    e.preventDefault();
    
    const isNewTemplate = !selectedTemplateId;
    const hasNewImage = fileInput.files.length > 0;
    
    if (isNewTemplate && !hasNewImage) {
        alert('Пожалуйста, загрузите изображение');
        return;
    }
    if (!templateName.value.trim()) {
        alert('Пожалуйста, введите название шаблона');
        return;
    }
    if (!geoSelect.value) {
        alert('Пожалуйста, выберите гео');
        return;
    }
    if (!currencySelect.value) {
        alert('Пожалуйста, выберите валюту');
        return;
    }

    const formData = new FormData(this);
    
    if (selectedTemplateId) {
        formData.append('template_id', selectedTemplateId);
    }

    // Always add current settings to formData
    formData.append('text_size', sizeInput.value);
    formData.append('skew_angle', angleInput.value);
    formData.append('text_alignment', alignSelect.value);
    formData.append('text_color', colorInput.value);
    formData.append('position_x', posXInput.value);
    formData.append('position_y', posYInput.value);
    formData.append('geo', geoSelect.value);
    formData.append('currency', currencySelect.value);
    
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
        if (data.success) {            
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

  // Update geo and currency select event listeners
  geoSelect.addEventListener('change', function() {
    const template = window.templates.find(t => t.id === selectedTemplateId);
    if (!template || !template.images) return;

    const currentGeo = this.value;
    const currentCurrency = currencySelect.value;

    const matchingImageIndex = template.images.findIndex(img =>
      img.geo === currentGeo && img.currency === currentCurrency
    );

    if (matchingImageIndex !== -1) {
      navigateToImage(matchingImageIndex);
    } else {
      // If no matching image, display nothing and reset settings
      displayImageSettings(null);
      renderImageNavigationButtons(template.images, -1); // No active button
    }
  });

  currencySelect.addEventListener('change', function() {
    const template = window.templates.find(t => t.id === selectedTemplateId);
    if (!template || !template.images) return;

    const currentGeo = geoSelect.value;
    const currentCurrency = this.value;

    const matchingImageIndex = template.images.findIndex(img =>
      img.geo === currentGeo && img.currency === currentCurrency
    );

    if (matchingImageIndex !== -1) {
      navigateToImage(matchingImageIndex);
    } else {
      // If no matching image, display nothing and reset settings
      displayImageSettings(null);
      renderImageNavigationButtons(template.images, -1); // No active button
    }
  });

  // Event listeners for navigation arrows
  const leftArrowButton = document.querySelector('.left-button');
  const rightArrowButton = document.querySelector('.right-button');

  if (leftArrowButton) {
    leftArrowButton.addEventListener('click', () => {
      navigateToImage(currentImageIndex - 1);
    });
  }

  if (rightArrowButton) {
    rightArrowButton.addEventListener('click', () => {
      navigateToImage(currentImageIndex + 1);
    });
  }

  // Function to display image settings on canvas and form inputs
  function displayImageSettings(imageObject) {
    if (imageObject) {
      sizeInput.value = imageObject.text_size;
      angleInput.value = imageObject.skew_angle;
      alignSelect.value = imageObject.text_alignment;
      colorInput.value = imageObject.text_color.replace('#', '');
      posXInput.value = imageObject.position_x;
      posYInput.value = imageObject.position_y;
      currentImageUrl = imageObject.image_url;

      // Update geo and currency dropdowns
      if (geoSelect) geoSelect.value = imageObject.geo || '';
      if (currencySelect) currencySelect.value = imageObject.currency || '';
      if (geoSelectDisplay) geoSelectDisplay.textContent = imageObject.geo || 'Выберите гео';

      if (imageObject.image_url && imageObject.image_url !== 'tmp') {
        // Получаем путь к видео на основе пути к превью
        const previewFilename = imageObject.image_url.split('/').pop();
        const videoFilename = previewFilename.replace(/\.(jpg|jpeg|png)$/i, '.mp4');
        const videoUrl = '/uploads/videos/' + videoFilename;
        
        // Подготавливаем видео
        prepareVideo(videoUrl);
        
        canvasEl.style.backgroundImage = `url(${imageObject.image_url})`;
        canvasEl.style.backgroundSize = 'contain';
        canvasEl.style.backgroundPosition = 'center';
        canvasEl.style.backgroundRepeat = 'no-repeat';
        
        image.width = 1000;
        image.height = 1000;
        
        rect.x = imageObject.position_x;
        rect.y = imageObject.position_y;
        requestAnimationFrame(draw);
      } else {
        currentImageUrl = null;
        prepareVideo(null);
        canvasEl.style.backgroundImage = 'none';
        ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
      }
    } else {
      // Reset form if no image found
      sizeInput.value = 45;
      angleInput.value = 0;
      alignSelect.value = 'center';
      colorInput.value = '000000';
      posXInput.value = 500;
      posYInput.value = 500;
      currentImageUrl = null;
      prepareVideo(null);
      canvasEl.style.backgroundImage = 'none';
      ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
    }
    updateColorPreview();
  }

  // Function to render image navigation buttons
  function renderImageNavigationButtons(images, activeIndex) {
    const imageNavButtonsContainer = document.querySelector('.image-nav-buttons');
    if (!imageNavButtonsContainer) return;
    imageNavButtonsContainer.innerHTML = '';
    if (!images || !Array.isArray(images) || images.length === 0) return;

    const total = images.length;
    const maxButtons = 5;
    let start = 0;
    let end = total;

    if (total > maxButtons) {
      if (activeIndex <= 2) {
        start = 0;
        end = maxButtons;
      } else if (activeIndex >= total - 3) {
        start = total - maxButtons;
        end = total;
      } else {
        start = activeIndex - 2;
        end = activeIndex + 3;
      }
    }

    for (let i = start; i < end; i++) {
      const button = document.createElement('button');
      button.type = 'button';
      button.classList.add('image-nav-button');
      if (i === activeIndex) {
        button.classList.add('active');
      }
      button.textContent = i + 1;
      button.dataset.index = i;
      button.addEventListener('click', (e) => {
        navigateToImage(parseInt(e.target.dataset.index));
      });
      imageNavButtonsContainer.appendChild(button);
    }
  }

  // Function to navigate to a specific image by index
  function navigateToImage(index) {
    const template = window.templates.find(t => t.id === selectedTemplateId);
    if (!template || !template.images || template.images.length === 0) {
      return;
    }

    let newIndex = index;
    if (newIndex < 0) {
      newIndex = template.images.length - 1; // Wrap around to end
    } else if (newIndex >= template.images.length) {
      newIndex = 0; // Wrap around to beginning
    }

    currentImageIndex = newIndex;
    displayImageSettings(template.images[currentImageIndex]);
    renderImageNavigationButtons(template.images, currentImageIndex);
    
    // Save current image index
    sessionStorage.setItem('selectedImageIndex', currentImageIndex);
  }

  // Делегирование событий для кнопок clear в дропдауне
  if (geoSelectOptions) {
    geoSelectOptions.addEventListener('click', function(e) {
      if (e.target.closest('.clear-geo-btn')) {
        e.preventDefault();
        e.stopPropagation();

        const geoItem = e.target.closest('.select-item');
        const geo = geoItem.dataset.value;
        const currencySelect = document.getElementById('currencySelect');
        const currency = currencySelect ? currencySelect.value : '';

        if (!geo || !currency) {
          console.error('Geo or currency not found', {geo, currency});
          return;
        }

        // Сохраняем параметры для удаления и показываем модалку
        imageDeleteGeo = geo;
        imageDeleteCurrency = currency;
        document.getElementById('deleteImageModal').style.display = 'flex';
      }
    });
  }

  // --- Обработчики для модального окна удаления картинки ---
  const deleteImageModal = document.getElementById('deleteImageModal');
  const confirmImageDeleteBtn = document.getElementById('confirmImageDeleteBtn');
  const cancelImageDeleteBtn = document.getElementById('cancelImageDeleteBtn');

  if (confirmImageDeleteBtn) {
    confirmImageDeleteBtn.addEventListener('click', function() {
      if (!imageDeleteGeo || !imageDeleteCurrency || !selectedTemplateId) return;
      const formData = new FormData();
      formData.append('action', 'delete_template_image');
      formData.append('geo', imageDeleteGeo);
      formData.append('currency', imageDeleteCurrency);
      formData.append('template_id', selectedTemplateId);
      fetch('admin.php', {
        method: 'POST',
        body: formData
      })
      .then(response => response.json())
      .then(data => {
        if (data.success) {
          location.reload();
        } else {
          console.error('Error deleting image:', data.error);
          alert('Ошибка удаления: ' + data.error);
        }
      })
      .catch(error => {
        console.error('Error:', error);
        alert('Ошибка запроса: ' + error);
      });
      // Скрываем модалку и очищаем переменные
      deleteImageModal.style.display = 'none';
      imageDeleteGeo = null;
      imageDeleteCurrency = null;
    });
  }

  if (cancelImageDeleteBtn) {
    cancelImageDeleteBtn.addEventListener('click', function() {
      deleteImageModal.style.display = 'none';
      imageDeleteGeo = null;
      imageDeleteCurrency = null;
    });
  }

  // Клик вне модалки — закрыть
  if (deleteImageModal) {
    deleteImageModal.addEventListener('click', function(e) {
      if (e.target === deleteImageModal) {
        deleteImageModal.style.display = 'none';
        imageDeleteGeo = null;
        imageDeleteCurrency = null;
      }
    });
  }

  const customSelect = document.querySelector('.custom-select');
  if (customSelect) customSelect.classList.remove('hidden');
  const inputWithButton = document.querySelector('.input-with-button');
  if (inputWithButton) inputWithButton.style.display = 'none';

  // Function to load all currencies from database
  function loadAllCurrencies() {
    fetch('admin.php?action=get_countries&search=')
      .then(res => res.json())
      .then(data => {
        data.forEach(item => {
          countryCurrency[item.country_code] = item.currency;
        });
      })
      .catch(error => {
        console.error('Error loading currencies:', error);
      });
  }

  // Load currencies on page load
  loadAllCurrencies();

  // Add click handlers for currency suggestions
  if (currencySuggestions) {
    currencySuggestions.addEventListener('mousedown', function(e) {
      if (!e.target.classList.contains('autocomplete-suggestion')) return;
      const currency = e.target.textContent;
      
      // Add new currency to the list if it doesn't exist
      if (!currencyList.includes(currency)) {
        currencyList.push(currency);
        renderCurrencyList();
      }

      // Select the new currency in the dropdown
      if (currencySelect) currencySelect.value = currency;
      
      // Hide input and show dropdown
      if (currencyInput) currencyInput.style.display = 'none';
      currencySuggestions.style.display = 'none';
      if (currencySelect) currencySelect.style.display = 'block';
      addCurrencyBtn.classList.remove('selected');
    });
  }

  // Add document click handler to close input when clicking outside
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
})();