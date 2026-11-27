# Simulador de Controle PID

Aplicação web para simulação e visualização de sistemas físicos controlados por um controlador PID, com gráficos, métricas de desempenho, animação da planta, histórico de ensaios e relatórios em PDF.

## 👥 Integrantes

- Gabriel Vaz de Sá Melo Marcondes de Andrade — desenvolvimento completo (backend, frontend, motor de simulação e documentação)

Projeto individual da disciplina **Projeto de Desenvolvimento de Sistemas** — Engenharia da Computação, Universidade do Vale do Paraíba (UNIVAP).
Professor: Prof. Me. Hélio Esperidião.

## 📌 Descrição

O controlador PID é a estrutura de controle mais usada na indústria, mas seu estudo costuma ficar restrito a equações e gráficos. Este sistema permite ajustar os ganhos **Kp**, **Ki** e **Kd** e observar, em uma única tela, a resposta do sistema, o sinal de controle, as métricas de desempenho e uma animação da planta em movimento.

Plantas simuladas:

| Planta | Variável controlada | Característica |
| --- | --- | --- |
| Tanque de água | Nível (m) | 1ª ordem, não linear |
| Massa-mola-amortecedor | Posição (m) | 2ª ordem, oscilatório |
| Motor CC | Velocidade (rad/s) | 1ª ordem |
| Servomotor | Ângulo (°) | 2ª ordem com integrador |

Funcionalidades:

- Cadastro, login e logout com autenticação por token JWT
- Configuração dos parâmetros físicos, do setpoint e dos ganhos do PID
- Simulação no servidor com PID discreto, saturação do atuador, anti-windup e integração Runge-Kutta de 4ª ordem
- Gráficos da resposta e do sinal de controle, com quatro métricas: sobressinal, tempo de subida, tempo de acomodação e erro em regime permanente
- Animação da planta em Canvas 2D, sincronizada com a simulação
- Página de descrição de cada planta e de seus parâmetros
- Histórico por usuário: salvar, rever, comparar até três ensaios da mesma planta e excluir
- Exportação de relatórios em PDF (de uma simulação ou de uma comparação)

## 🛠️ Tecnologias

- **Frontend:** HTML, CSS e JavaScript (sem frameworks), Chart.js, Canvas 2D e jsPDF
- **Backend:** Node.js e Express, no padrão MVC com camada de serviços
- **Banco de dados:** MongoDB, com Mongoose
- **Segurança:** JWT (jsonwebtoken) e bcrypt (bcryptjs)

## ⚙️ Como executar

Pré-requisitos: [Node.js](https://nodejs.org/) (versão LTS) e [MongoDB Community Server](https://www.mongodb.com/try/download/community) instalados e em execução.

1. Clone o repositório:
   ```bash
   git clone [link do repositório]
   cd pid-simulator
   ```
2. Instale as dependências:
   ```bash
   npm install
   ```
3. Configure o `.env` a partir do modelo:
   ```bash
   cp .env.example .env
   ```
   No Windows (PowerShell): `Copy-Item .env.example .env`. Depois, troque o valor de `JWT_SECRET` por uma chave própria.
4. Garanta que o MongoDB está rodando em `mongodb://localhost:27017`. Não é preciso importar nenhum script: o banco e as coleções são criados automaticamente no primeiro uso.
5. Rode o projeto:
   ```bash
   npm start
   ```
6. Acesse `http://localhost:3000`, crie uma conta e faça login.

## 🗄️ Banco de dados

O sistema usa o MongoDB (banco não relacional). Ao iniciar, a aplicação se conecta ao banco `pid-simulator` definido em `MONGODB_URI` e cria duas coleções quando necessário:

- **users** — nome, e-mail (único) e senha armazenada como hash bcrypt
- **simulations** — usuário dono, nome do ensaio, planta, parâmetros, ganhos, séries de resultados (tempo, saída, controle e erro), métricas e data

## 📁 Estrutura do projeto

```
pid-simulator/
├── public/                 # Frontend
│   ├── css/style.css
│   ├── js/                 # api, auth, meta, dashboard, plantInfo, animations, history, pdf
│   └── pages/              # login, register, dashboard, plant-info, history
├── src/                    # Backend
│   ├── app.js              # Ponto de entrada do servidor
│   ├── config/db.js        # Conexão com o MongoDB
│   ├── routes/             # Rotas da API
│   ├── controllers/        # Recebem a requisição e devolvem a resposta
│   ├── services/           # Regras de negócio
│   ├── models/             # Modelos User e Simulation (Mongoose)
│   ├── middlewares/auth.js # Verificação do token JWT
│   └── engine/             # Motor de simulação: plantas, PID, RK4 e métricas
├── .env.example
└── package.json
```

## 🔌 Rotas da API

| Método | Rota | Descrição |
| --- | --- | --- |
| POST | `/api/auth/register` | Cadastro de usuário |
| POST | `/api/auth/login` | Login (retorna o token JWT) |
| GET | `/api/simulation/plants` | Lista as plantas e seus valores padrão |
| POST | `/api/simulation` | Executa uma simulação |
| POST | `/api/simulation/save` | Salva uma simulação no histórico |
| GET | `/api/simulation/history` | Lista o histórico do usuário |
| GET | `/api/simulation/history/:id` | Busca uma simulação salva |
| DELETE | `/api/simulation/history/:id` | Exclui uma simulação salva |

As rotas de simulação exigem o cabeçalho `Authorization: Bearer <token>`.

## 📚 Referências

- ÅSTRÖM, K. J.; HÄGGLUND, T. **Advanced PID control**. Research Triangle Park: ISA, 2006.
- BUTCHER, J. C. **Numerical methods for ordinary differential equations**. 3. ed. Chichester: John Wiley & Sons, 2016.
- NISE, N. S. **Engenharia de sistemas de controle**. 7. ed. Rio de Janeiro: LTC, 2017.
- OGATA, K. **Engenharia de controle moderno**. 5. ed. São Paulo: Pearson Prentice Hall, 2010.

Documentações oficiais: [Node.js](https://nodejs.org/docs/latest/api/), [Express](https://expressjs.com/), [Mongoose](https://mongoosejs.com/docs/), [MongoDB](https://www.mongodb.com/docs/), [Chart.js](https://www.chartjs.org/docs/latest/), [jsPDF](https://artskydj.github.io/jsPDF/docs/) e [JSON Web Tokens](https://jwt.io/introduction).

## 🔗 Repositório

https://github.com/GabrielVsmmAndrade/-simulador-controle-pid-
