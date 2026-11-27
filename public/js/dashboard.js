requireAuth();

// Os rótulos das plantas, parâmetros e métricas ficam em meta.js,
// porque a tela de histórico e o relatório em PDF usam os mesmos.

// Ganhos iniciais que sabemos que funcionam bem (validados na Etapa 2),
// pra o usuário já começar de um ponto razoável em vez de zero.
const DEFAULT_PID = {
  tank: { kp: 2, ki: 0.5, kd: 0.1 },
  massSpringDamper: { kp: 60, ki: 60, kd: 8 },
  dcMotor: { kp: 0.8, ki: 2, kd: 0.01 },
  servoMotor: { kp: 15, ki: 5, kd: 2 },
};

const DEFAULT_DURATION = {
  tank: 20,
  massSpringDamper: 5,
  dcMotor: 3,
  servoMotor: 3,
};

const GAIN_SLIDER_MAX = {
  tank: 10,
  massSpringDamper: 300,
  dcMotor: 10,
  servoMotor: 50,
};

const FIXED_DT = 0.01;

let plantsData = {};
let currentPlant = 'tank';
let responseChart = null;
let controlChart = null;
let plantAnimation = null;
let lastResult = null; // última simulação executada (base para salvar e exportar)

// ---------- Carregamento inicial ----------

async function loadPlants() {
  const list = await apiRequest('/simulation/plants');
  plantsData = {};
  list.forEach((p) => { plantsData[p.key] = p; });
  renderConfigFor(currentPlant);
}

// ---------- Renderização dos formulários dinâmicos ----------

function sliderStep(max) {
  if (max <= 10) return 0.01;
  if (max <= 50) return 0.1;
  return 1;
}

function renderConfigFor(plantKey) {
  const plant = plantsData[plantKey];
  if (!plant) return;

  renderPlantParamFields(plantKey, plant);
  renderPidFields(plantKey, plant);

  const infoLink = document.getElementById('plant-info-link');
  infoLink.href = `plant-info.html?plant=${plantKey}`;
}

function renderPlantParamFields(plantKey, plant) {
  const container = document.getElementById('plant-params-fields');
  container.innerHTML = '';

  Object.entries(plant.defaultParams).forEach(([key, value]) => {
    const meta = paramMeta(plantKey, key);

    const field = document.createElement('div');
    field.className = 'field';
    field.innerHTML = `
      <div class="field-label-row">
        <label for="param-${key}">${meta.label}</label>
        <span class="unit">${meta.unit}</span>
      </div>
      <input type="number" id="param-${key}" data-param="${key}" value="${value}" step="any" min="0">
    `;
    container.appendChild(field);
  });
}

function renderPidFields(plantKey, plant) {
  const container = document.getElementById('pid-params-fields');
  container.innerHTML = '';

  const defaults = DEFAULT_PID[plantKey] || { kp: 0, ki: 0, kd: 0 };
  const max = GAIN_SLIDER_MAX[plantKey] || 100;
  const step = sliderStep(max);

  ['kp', 'ki', 'kd'].forEach((gain) => {
    const field = document.createElement('div');
    field.className = 'field';
    field.innerHTML = `
      <label for="gain-${gain}">${gain.toUpperCase()} (${GAIN_LABELS[gain]})</label>
      <div class="slider-row">
        <input type="range" id="slider-${gain}" min="0" max="${max}" step="${step}" value="${defaults[gain]}">
        <input type="number" id="gain-${gain}" data-gain="${gain}" value="${defaults[gain]}" step="any" min="0">
      </div>
    `;
    container.appendChild(field);
  });

  const setpointMeta = SETPOINT_META[plantKey] || { label: 'Setpoint', unit: '' };
  const setpointField = document.createElement('div');
  setpointField.className = 'field';
  setpointField.innerHTML = `
    <div class="field-label-row">
      <label for="setpoint">${setpointMeta.label}</label>
      <span class="unit">${setpointMeta.unit}</span>
    </div>
    <input type="number" id="setpoint" value="${plant.defaultSetpoint}" step="any">
  `;
  container.appendChild(setpointField);

  const durationField = document.createElement('div');
  durationField.className = 'field';
  durationField.innerHTML = `
    <label for="duration">Duração da simulação (s)</label>
    <input type="number" id="duration" value="${DEFAULT_DURATION[plantKey] || 5}" step="any" min="0.1" max="120">
  `;
  container.appendChild(durationField);

  // Sincroniza slider <-> campo numérico de cada ganho
  ['kp', 'ki', 'kd'].forEach((gain) => {
    const slider = document.getElementById(`slider-${gain}`);
    const number = document.getElementById(`gain-${gain}`);
    slider.addEventListener('input', () => { number.value = slider.value; });
    number.addEventListener('input', () => { slider.value = number.value; });
  });
}

// ---------- Troca de planta ----------

const plantButtons = document.querySelectorAll('.plant-option');
plantButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    plantButtons.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    currentPlant = btn.dataset.plant;
    renderConfigFor(currentPlant);
    hideResults();
  });
});

// ---------- Coleta e validação ----------

function collectPlantParams() {
  const inputs = document.querySelectorAll('#plant-params-fields input[data-param]');
  const params = {};
  inputs.forEach((input) => { params[input.dataset.param] = Number(input.value); });
  return params;
}

function collectPid() {
  return {
    kp: Number(document.getElementById('gain-kp').value),
    ki: Number(document.getElementById('gain-ki').value),
    kd: Number(document.getElementById('gain-kd').value),
  };
}

function validateForm(plantParams, pid, setpoint, duration) {
  for (const [key, value] of Object.entries(plantParams)) {
    if (!Number.isFinite(value) || value <= 0) {
      return `O parâmetro "${key}" precisa ser um número maior que zero`;
    }
  }
  for (const [key, value] of Object.entries(pid)) {
    if (!Number.isFinite(value) || value < 0) {
      return `O ganho "${key.toUpperCase()}" precisa ser um número maior ou igual a zero`;
    }
  }
  if (!Number.isFinite(setpoint)) {
    return 'O setpoint precisa ser um número válido';
  }
  if (!Number.isFinite(duration) || duration <= 0 || duration > 120) {
    return 'A duração precisa ser um número entre 0 e 120 segundos';
  }
  return null;
}

// ---------- Simulação ----------

document.getElementById('simulate-btn').addEventListener('click', async () => {
  const errorEl = document.getElementById('simulate-error');
  const button = document.getElementById('simulate-btn');
  errorEl.textContent = '';

  const plantParams = collectPlantParams();
  const pid = collectPid();
  const setpoint = Number(document.getElementById('setpoint').value);
  const duration = Number(document.getElementById('duration').value);

  const validationError = validateForm(plantParams, pid, setpoint, duration);
  if (validationError) {
    errorEl.textContent = validationError;
    return;
  }

  button.classList.add('loading');
  button.disabled = true;

  try {
    const result = await apiRequest('/simulation', {
      method: 'POST',
      body: { plantType: currentPlant, plantParams, pid, setpoint, duration, dt: FIXED_DT },
    });
    renderResults(result);
  } catch (err) {
    errorEl.textContent = err.message;
  } finally {
    button.classList.remove('loading');
    button.disabled = false;
  }
});

// ---------- Resultados: gráficos e métricas ----------

function hideResults() {
  if (plantAnimation) plantAnimation.stop();
  lastResult = null;
  document.getElementById('results-empty').hidden = false;
  document.getElementById('results-content').hidden = true;
}

function renderResults(result) {
  lastResult = result;
  document.getElementById('save-feedback').textContent = '';
  document.getElementById('results-empty').hidden = true;
  const content = document.getElementById('results-content');
  content.hidden = false;
  // Reinicia a animação de reveal a cada nova simulação
  content.style.animation = 'none';
  void content.offsetWidth;
  content.style.animation = '';

  renderCharts(result);
  renderMetrics(result.metrics);
  renderAnimation(result);
}

// A animação só pode medir o canvas depois que a área de resultados está visível,
// por isso é criada/carregada aqui e não na inicialização da página.
function renderAnimation(result) {
  if (!plantAnimation) {
    plantAnimation = new PlantAnimation({
      canvas: document.getElementById('plant-canvas'),
      playBtn: document.getElementById('anim-play'),
      restartBtn: document.getElementById('anim-restart'),
      slider: document.getElementById('anim-slider'),
      readout: document.getElementById('anim-time'),
    });
  }
  const plant = plantsData[result.plant];
  plantAnimation.load(result, plant && plant.controlLimits);
}

function renderCharts(result) {
  const yLabel = outputLabel(result.plant);

  if (responseChart) responseChart.destroy();
  if (controlChart) controlChart.destroy();

  const responseCtx = document.getElementById('response-chart');
  responseChart = new Chart(responseCtx, {
    type: 'line',
    data: {
      labels: result.time,
      datasets: [
        {
          label: yLabel,
          data: result.output,
          borderColor: '#4fd897',
          backgroundColor: 'transparent',
          borderWidth: 1.5,
          pointRadius: 0,
        },
        {
          label: 'Setpoint',
          data: result.time.map(() => result.setpoint),
          borderColor: '#e3a94a',
          borderDash: [6, 4],
          borderWidth: 1,
          pointRadius: 0,
        },
      ],
    },
    options: chartOptions('Tempo (s)', yLabel),
  });

  const controlCtx = document.getElementById('control-chart');
  controlChart = new Chart(controlCtx, {
    type: 'line',
    data: {
      labels: result.time,
      datasets: [
        {
          label: 'Sinal de controle',
          data: result.control,
          borderColor: '#aeb4ba',
          backgroundColor: 'transparent',
          borderWidth: 1.5,
          pointRadius: 0,
        },
      ],
    },
    options: chartOptions('Tempo (s)', 'Controle u(t)'),
  });
}

function renderMetrics(metrics) {
  document.getElementById('metrics-grid').innerHTML = metricsGridHtml(metrics);
}

// ---------- Salvar no histórico ----------

const saveDialog = document.getElementById('save-dialog');

function suggestedName() {
  if (!lastResult) return '';
  return `${plantLabel(lastResult.plant)} — Kp ${num(lastResult.pid.kp)}`;
}

document.getElementById('save-btn').addEventListener('click', () => {
  if (!lastResult) return;
  document.getElementById('save-error').textContent = '';
  const nameInput = document.getElementById('save-name');
  nameInput.value = suggestedName();
  saveDialog.showModal();
  nameInput.select();
});

document.getElementById('save-cancel').addEventListener('click', () => saveDialog.close());

document.getElementById('save-form').addEventListener('submit', async (event) => {
  event.preventDefault();

  const name = document.getElementById('save-name').value.trim();
  const errorEl = document.getElementById('save-error');
  const confirmBtn = document.getElementById('save-confirm');

  if (!name) {
    errorEl.textContent = 'Informe um nome para a simulação';
    return;
  }

  confirmBtn.disabled = true;
  try {
    // O backend recalcula a simulação a partir dos parâmetros,
    // por isso enviamos a configuração e não as séries do gráfico.
    await apiRequest('/simulation/save', {
      method: 'POST',
      body: {
        name,
        plantType: lastResult.plant,
        plantParams: lastResult.params,
        pid: lastResult.pid,
        setpoint: lastResult.setpoint,
        duration: lastResult.duration,
        dt: lastResult.dt,
      },
    });
    saveDialog.close();
    const feedback = document.getElementById('save-feedback');
    feedback.textContent = `"${name}" salva no histórico`;
  } catch (err) {
    errorEl.textContent = err.message;
  } finally {
    confirmBtn.disabled = false;
  }
});

// ---------- Exportar PDF ----------

document.getElementById('pdf-btn').addEventListener('click', () => {
  if (!lastResult) return;
  const feedback = document.getElementById('save-feedback');
  try {
    PdfReport.single({ ...lastResult, name: suggestedName() });
    feedback.textContent = 'PDF gerado';
  } catch (err) {
    feedback.textContent = err.message;
  }
});

// ---------- Inicialização ----------

loadPlants().catch((err) => {
  document.getElementById('simulate-error').textContent = err.message;
});
