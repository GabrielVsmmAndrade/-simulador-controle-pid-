/**
 * Metadados de exibição compartilhados pelas telas (dashboard, histórico, PDF).
 *
 * O backend devolve apenas chaves e números; é aqui que decidimos como cada
 * planta, parâmetro e métrica aparece para o usuário.
 */

const PLANT_LABELS = {
  tank: 'Tanque de água',
  massSpringDamper: 'Massa-mola-amortecedor',
  dcMotor: 'Motor DC',
  servoMotor: 'Servomotor',
};

const PARAM_META = {
  tank: {
    area: { label: 'Área do tanque', unit: 'm²' },
    outflowCoeff: { label: 'Coef. de vazão de saída', unit: '' },
  },
  massSpringDamper: {
    mass: { label: 'Massa', unit: 'kg' },
    k: { label: 'Constante elástica (k)', unit: 'N/m' },
    b: { label: 'Amortecimento (b)', unit: 'N·s/m' },
  },
  dcMotor: {
    inertia: { label: 'Momento de inércia (J)', unit: 'kg·m²' },
    friction: { label: 'Atrito viscoso (b)', unit: 'N·m·s' },
    torqueConst: { label: 'Constante de torque (K)', unit: 'N·m/V' },
  },
  servoMotor: {
    inertia: { label: 'Momento de inércia (J)', unit: 'kg·m²' },
    friction: { label: 'Atrito viscoso (b)', unit: 'N·m·s' },
    torqueConst: { label: 'Constante de torque (K)', unit: 'N·m/V' },
  },
};

const SETPOINT_META = {
  tank: { label: 'Nível desejado', unit: 'm' },
  massSpringDamper: { label: 'Posição desejada', unit: 'm' },
  dcMotor: { label: 'Velocidade desejada', unit: 'rad/s' },
  servoMotor: { label: 'Ângulo desejado', unit: '°' },
};

const GAIN_LABELS = {
  kp: 'Ganho Proporcional',
  ki: 'Ganho Integral',
  kd: 'Ganho Derivativo',
};

const OUTPUT_LABEL = {
  tank: 'Nível (m)',
  massSpringDamper: 'Posição (m)',
  dcMotor: 'Velocidade (rad/s)',
  servoMotor: 'Ângulo (°)',
};

const OUTPUT_UNIT = {
  tank: 'm',
  massSpringDamper: 'm',
  dcMotor: 'rad/s',
  servoMotor: '°',
};

function plantLabel(plant) {
  return PLANT_LABELS[plant] || plant;
}

function outputLabel(plant) {
  return OUTPUT_LABEL[plant] || 'Saída';
}

function outputUnit(plant) {
  return OUTPUT_UNIT[plant] || '';
}

function paramMeta(plant, key) {
  const meta = PARAM_META[plant] && PARAM_META[plant][key];
  if (meta) return meta;
  return { label: key.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()), unit: '' };
}

/**
 * Uniformiza os dois formatos que circulam no frontend:
 * o resultado cru de POST /api/simulation e o documento salvo no MongoDB
 * (que guarda as séries dentro de "results" e a planta em "plantType").
 */
function normalizeSim(sim) {
  const series = sim.results || sim;
  return {
    id: sim._id || sim.id || null,
    name: sim.name || '',
    plant: sim.plant || sim.plantType,
    plantLabel: sim.plantLabel || plantLabel(sim.plant || sim.plantType),
    params: sim.params || sim.plantParams || {},
    pid: sim.pid || {},
    setpoint: sim.setpoint,
    duration: sim.duration,
    dt: sim.dt,
    time: series.time || [],
    output: series.output || [],
    control: series.control || [],
    error: series.error || [],
    metrics: sim.metrics || {},
    createdAt: sim.createdAt || null,
  };
}

// Formata números sem casas decimais inúteis (2 → "2", 0.125 → "0.125")
function num(value, decimals = 3) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
  const n = Number(value);
  if (Number.isInteger(n)) return String(n);
  return String(Number(n.toFixed(decimals)));
}

function metricText(metrics, key) {
  const suffix = { overshootPercent: '%', riseTime: 's', settlingTime: 's', steadyStateError: '' }[key] || '';
  const value = metrics ? metrics[key] : null;
  if (value === null || value === undefined) return '—';
  return `${value}${suffix}`;
}

const METRIC_LABELS = {
  overshootPercent: 'Overshoot',
  riseTime: 'Tempo de subida',
  settlingTime: 'Tempo de acomodação',
  steadyStateError: 'Erro em regime',
};

// Escapa texto vindo do usuário (nomes de simulação) antes de injetar em HTML
function escapeHtml(text) {
  return String(text === null || text === undefined ? '' : text).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[c]);
}

// Opções padrão dos gráficos na interface (tema escuro), usadas pelas duas telas
function chartOptions(xLabel, yLabel) {
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 300 },
    interaction: { mode: 'index', intersect: false },
    scales: {
      x: {
        type: 'linear',
        title: { display: true, text: xLabel, color: '#868d94' },
        ticks: { color: '#868d94' },
        grid: { color: '#272c31' },
      },
      y: {
        title: { display: true, text: yLabel, color: '#868d94' },
        ticks: { color: '#868d94' },
        grid: { color: '#272c31' },
      },
    },
    plugins: {
      legend: { labels: { color: '#e7e9ea', boxWidth: 12 } },
    },
  };
}

function metricsGridHtml(metrics) {
  return ['overshootPercent', 'riseTime', 'settlingTime', 'steadyStateError']
    .map(
      (key) => `
    <div class="metric">
      <div class="metric-value mono">${metricText(metrics, key)}</div>
      <div class="metric-label">${METRIC_LABELS[key]}</div>
    </div>`
    )
    .join('');
}

function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (v) => String(v).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
