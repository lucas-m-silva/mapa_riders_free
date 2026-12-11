# Tecnologias Utilizadas nos Projetos

Este documento reúne o levantamento técnico das linguagens, frameworks, bibliotecas, serviços e arquiteturas utilizados nos dois projetos analisados.

---

## 1. Mapa Riders Free

**Caminho:** `C:\Users\lucas\OneDrive\Documentos\GitHub\mapa_riders_free`

Aplicação web estática de mapeamento interativo voltada para o registro de viagens e pontos turísticos, sem uso de bundlers ou frameworks JavaScript/CSS.

### Frontend & Interface
- **HTML5**: Estruturação da página principal (`index.html`) e do container do mapa (`mapa_riders_free.html`), integrados via `<iframe>`.
- **CSS3**: Estilização pura em arquivos dedicados (`css/layout.css` e `css/style.css`), incluindo layout responsivo, barra lateral retrátil e lightbox de imagens.
- **JavaScript (Vanilla ES6+)**: Lógica de interface, manipulação de DOM, autenticação visual, parsing de CSV e controle do mapa (`js/script.js` e scripts inline em `index.html`).
- **Assets Vetoriais e Raster**: Ícones de camadas em **SVG** (`icones/icones_camadas/`) e ícones de interface em **PNG** (`icones/icones_menu/`).

### Mapas & Geoprocessamento
- **Leaflet.js (`1.9.4`)**: Biblioteca principal para renderização e interação com o mapa (carregada via CDN `unpkg`).
- **Leaflet.markercluster (`1.4.1`)**: Agrupamento dinâmico de marcadores no mapa (via CDN `unpkg`).
- **Leaflet-hash (`0.2.1`)**: Sincronização da posição e zoom do mapa com o hash da URL (via CDN `unpkg`).
- **GeoJSON**: Camadas geográficas locais em `data/` para limites estaduais (`PI.geojson`, `MA.geojson`, `AC.geojson`) e pontos temáticos (`cachoeiras_pi.geojson`, `serra_da_capivara_pi.geojson`, `delta_do_rio_parnaiba_pi.geojson`, `bens_tombados_pi.geojson`, `barragem_pi.geojson`, `ecoturismo_pi.geojson`, `museu_pi.geojson`, `parques_pi.geojson`, `praias_pi.geojson`).
- **Provedores de Mapas Base (Tile Layers)**:
  - **OpenStreetMap** (`tile.openstreetmap.org`) para visualização de mapa padrão.
  - **Google Maps** (`mt1.google.com/vt/lyrs=y`) para visualização híbrida/satélite.

### Dados, Backend Serverless & Armazenamento
- **Google Sheets (CSV)**: Base de dados pública publicada como CSV e consumida diretamente no navegador via `fetch`, com conversão para JSON no cliente (`csvToJSON`).
- **Google Apps Script**: Endpoint web (`script.google.com`) acionado via `fetch` (`POST`) para envio, criação e edição de registros administrativos na planilha.
- **Google Drive**: Armazenamento externo de fotografias, exibidas na galeria/lightbox por meio da conversão de links para miniaturas (`drive.google.com/thumbnail`).

### APIs Nativas do Navegador
- **Fetch API**: Carregamento de planilhas CSV, arquivos `.geojson` e envio de dados para o Google Apps Script.
- **Web Crypto API** (`crypto.subtle.digest` com `SHA-256`): Geração de hash no cliente para validação de senha da área administrativa.

---

## 2. Aplicativo de Gastos & Manutenção Veicular (`aplicativos_gastos`)

**Caminho:** `C:\Users\lucas\Downloads\projetos\aplicativos_gastos`

Aplicativo multiplataforma (Android, iOS e Web) para gestão financeira pessoal e controle de manutenção preventiva de veículos.

### Linguagem & Tipagem
- **TypeScript (`~6.0.3`)**: Tipagem estática com modo estrito habilitado (`"strict": true` em `tsconfig.json`, estendendo `expo/tsconfig.base`).

### Framework & Plataforma Multiplataforma
- **React (`19.2.3`)** e **React Native (`0.86.3`)**: Base para construção da interface móvel nativa.
- **Expo SDK (`~57.0.27`)**: Ecossistema de desenvolvimento, build e execução, utilizando **Metro Bundler** (`@expo/metro-runtime ~4.0.1`), `expo-constants`, `expo-linking` e `expo-status-bar`.
- **Expo Router (`~57.0.25`)**: Roteamento e navegação tipada baseada em arquivos (`src/app/` com navegação em abas via `(tabs)`).
- **React Native Web (`^0.19.13`)** e **React DOM (`^19.2.3`)**: Suporte para execução da aplicação no navegador.

### Backend, Banco de Dados & Autenticação (BaaS)
- **Supabase** (`@supabase/supabase-js ^2.117.3` + `react-native-url-polyfill ^4.0.0`):
  - **Supabase Auth**: Autenticação e gerenciamento de sessão de usuários.
  - **PostgreSQL (`schema.sql`)**: Banco relacional com tabelas para contas (`accounts`), categorias (`categories`), transações (`transactions`), investimentos (`account_investments`), veículos (`vehicles`) e registros de manutenção (`maintenance_records`).
  - **PL/pgSQL (Functions & Triggers)**: Automação no banco de dados para atualização automática de saldos bancários ao inserir ou quitar transações (`update_account_balance`, `update_account_balance_on_update`).
  - **Row Level Security (RLS)**: Políticas de segurança em todas as tabelas garantindo isolamento de dados por usuário (`auth.uid() = user_id`).

### UI, Visualização de Dados & Navegação
- **Lucide React Native (`^1.52.0`)**: Biblioteca de ícones vetoriais.
- **React Native Chart Kit (`^7.0.4`)** + **React Native SVG (`15.15.4`)**: Renderização de gráficos interativos (pizza e linha).
- **React Native Safe Area Context (`~5.7.0`)** e **React Native Screens (`~4.26.0`)**: Suporte a áreas seguras da tela e otimização nativa de navegação.

### Estado & Armazenamento Local
- **AsyncStorage (`@react-native-async-storage/async-storage ^2.2.0`)**: Persistência local de sessões e preferências do usuário.
- **React Context API & Custom Hooks**: Gerenciamento global de tema (Dark/Light Mode) e internacionalização (PT / EN / ES) em `src/contexts/SettingsContext.tsx`, além de hooks dedicados para autenticação, finanças e manutenção (`src/hooks/`).
