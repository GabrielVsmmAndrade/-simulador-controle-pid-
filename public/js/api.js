// Usa a mesma origem que serviu a página (assim funciona se a porta do .env mudar);
// só cai no localhost:3000 se o arquivo for aberto direto pelo explorador (file://).
const API_BASE = window.location.origin.startsWith('http')
  ? `${window.location.origin}/api`
  : 'http://localhost:3000/api';

function getToken() {
  return localStorage.getItem('token');
}

function setToken(token) {
  localStorage.setItem('token', token);
}

function clearToken() {
  localStorage.removeItem('token');
}

/**
 * Wrapper de fetch que já injeta o token JWT (quando auth=true, padrão)
 * e padroniza o tratamento de erro: lança uma Error com a mensagem
 * que o backend retornou em { error: "..." }.
 */
async function apiRequest(path, { method = 'GET', body, auth = true } = {}) {
  const headers = { 'Content-Type': 'application/json' };

  if (auth) {
    const token = getToken();
    if (token) headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || 'Erro inesperado na requisição');
  }

  return data;
}
