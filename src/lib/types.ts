// Tipos das tabelas (espelham supabase/migrations/0001_estrutura.sql).

export type Papel = 'master' | 'atendente' | 'financeiro' | 'visualizador' | 'coordenador'
export type Canal = 'whatsapp' | 'ligacao'
export type Turno = 'comercial' | 'noite' | 'fim_de_semana'
export type StatusChamado =
  | 'chamado'
  | 'orcamento'
  | 'agendado'
  | 'no_local'
  | 'executado'
  | 'terceirizado'
  | 'cancelado'
export type StatusPagamento = 'pago' | 'parcial' | 'pendente'
export type MetodoPagamento = 'pix' | 'dinheiro' | 'cartao_credito' | 'cartao_debito' | 'boleto' | 'link_pagamento'

export interface HorarioComercial {
  /** dias ISO: 1 = segunda ... 7 = domingo */
  dias: number[]
  inicio: string // "08:00"
  fim: string // "18:00"
}

export interface Empresa {
  id: string
  nome: string
  slug: string
  config: {
    horario_comercial?: HorarioComercial
    romaneio_modelo?: string
    [k: string]: unknown
  }
  ativo: boolean
}

export interface Profile {
  id: string
  empresa_id: string
  nome: string
  papel: Papel
  ativo: boolean
  /** praça em que cai ao entrar (sem escolha salva) */
  praca_padrao_id?: string | null
  /** null = todas; atendente fixa só nas dela */
  pracas_permitidas?: string[] | null
  /** cuida da frota: lança multas e gera termos (além do master) */
  pode_multas?: boolean
  /** vê a aba Plantão (comissão de fim de semana das atendentes) */
  ve_plantao?: boolean
}

export interface Marca {
  id: string
  empresa_id: string
  nome: string
  nome_curto: string
  cor: string | null
  logo_url: string | null
  ordem: number
  ativo: boolean
}

export interface Praca {
  id: string
  empresa_id: string
  nome: string
  uf: string | null
  cidades: string[]
  /** cobre várias cidades (ES): o chamado pede a cidade e a lista mostra/filtra por ela */
  por_cidade?: boolean
  ordem: number
  ativo: boolean
}

export interface Site {
  id: string
  empresa_id: string
  praca_id: string
  marca_id: string
  telefone: string | null
  url: string | null
  ativo: boolean
}

export interface Regiao {
  id: string
  praca_id: string
  nome: string
  ordem: number
}

export interface Tecnico {
  id: string
  empresa_id: string
  praca_id: string | null
  nome: string
  telefone: string | null
  grupo_whatsapp_url: string | null
  percentual_comissao: number
  ativo: boolean
  /** outras praças que também atende (ex.: Rio → Petrópolis) */
  pracas_extra?: string[]
  /** "123.456.789-09" — confere a assinatura do termo de multa */
  cpf?: string | null
  cnh?: string | null
}

export interface Problema {
  id: string
  nome: string
  ordem: number
  ativo: boolean
}

export interface Servico {
  id: string
  nome: string
  modelo_texto: string | null
  campos: string[]
  unidade: string
  valor_padrao: number | null
  ordem: number
  ativo: boolean
}

export interface Motivo {
  id: string
  status: Exclude<StatusChamado, 'agendado' | 'executado'>
  nome: string
  ordem: number
  ativo: boolean
}

export interface Endereco {
  cep: string | null
  logradouro: string | null
  numero_endereco: string | null
  complemento: string | null
  bairro: string | null
  cidade: string | null
  uf: string | null
  referencia: string | null
}

export interface Cliente {
  id: string
  empresa_id: string
  nome: string
  telefone: string | null
  telefone_norm: string | null
  telefone2: string | null
  cpf_cnpj: string | null
  email: string | null
  cep: string | null
  logradouro: string | null
  numero: string | null
  complemento: string | null
  bairro: string | null
  cidade: string | null
  uf: string | null
  referencia: string | null
  negativado: boolean
  motivo_negativo: string | null
  observacoes: string | null
  created_at: string
}

export interface Chamado extends Endereco {
  id: string
  empresa_id: string
  numero: string
  praca_id: string
  marca_id: string
  regiao_id: string | null
  regiao_manual: boolean
  cliente_id: string | null
  canal: Canal
  data_contato: string // yyyy-mm-dd
  hora_contato: string // HH:MM:SS
  turno: Turno
  turno_manual: boolean
  nome_contato: string | null
  telefone: string | null
  telefone_norm: string | null
  problema: string | null
  status: StatusChamado
  motivo_id: string | null
  motivo_obs: string | null
  agendado_data: string | null
  agendado_hora: string | null
  tecnico_id: string | null
  /** segundo técnico responsável (serviço dividido, metade pra cada) */
  tecnico2_id?: string | null
  valor_orcamento: number | null
  parceiro: string | null
  /** terceirizado: valor do serviço feito pelo parceiro */
  valor_terceirizado: number | null
  /** % que fica com a empresa (padrão 50) */
  percentual_terceirizado: number
  /** calculado pelo banco: valor × % */
  receita_terceirizado: number
  observacoes: string | null
  pos_venda: boolean
  romaneio_enviado_em: string | null
  /** retorno de um serviço (sem valor, a não ser que vire OS nova) */
  retorno?: boolean
  /** serviço original do retorno, se está no sistema */
  retorno_de?: string | null
  /** link do mapa / coordenadas exatas do cliente (vai no romaneio no lugar da busca pelo endereço) */
  localizacao?: string | null
  /** preenchido com a IA: gravação, conversa colada ou arquivo de áudio */
  via_ia?: 'gravacao' | 'texto' | 'arquivo' | null
  /** importado sem marca: aparece nas duas marcas da praça até confirmar */
  marca_a_confirmar?: boolean
  os_legado: string | null
  atendente_id: string | null
  atendente_nome: string | null
  updated_by: string | null
  excluido_em: string | null
  created_at: string
  updated_at: string
}

/** Campos aceitos pela RPC criar_chamado. */
export type NovoChamado = Partial<Endereco> & {
  praca_id: string
  marca_id: string
  cliente_id?: string | null
  canal?: Canal
  data_contato?: string
  hora_contato?: string
  /** só quando a atendente escolhe na mão; sem isso o banco calcula */
  turno?: Turno | null
  nome_contato?: string | null
  telefone?: string | null
  problema?: string | null
  status?: StatusChamado
  agendado_data?: string | null
  agendado_hora?: string | null
  tecnico_id?: string | null
  tecnico2_id?: string | null
  valor_orcamento?: number | null
  motivo_id?: string | null
  motivo_obs?: string | null
  parceiro?: string | null
  valor_terceirizado?: number | null
  percentual_terceirizado?: number
  observacoes?: string | null
}

export interface HistoricoChamado {
  id: number
  chamado_id: string
  usuario_id: string | null
  usuario_nome: string | null
  acao: 'criado' | 'status' | 'editado' | 'excluido' | 'restaurado' | 'os'
  de: string | null
  para: string | null
  campos: string[] | null
  created_at: string
}

export interface PagamentoLinha {
  metodo: MetodoPagamento
  valor: number
  parcelas?: number
  /** parte que o cliente ainda vai pagar (não conta como pago) */
  pendente?: boolean
  /** vencimento da parte a receber (yyyy-mm-dd) */
  vencimento?: string
  /** link de pagamento (cartão de crédito, até 12x): o cliente pagou juros do parcelamento */
  juros?: boolean
  /** link de pagamento: total cobrado no link/maquininha (com juros, se teve) */
  valor_cobrado?: number
  /** link de pagamento: o que entrou líquido na conta (depois das taxas), se já se sabe */
  valor_liquido?: number
}

export interface OrdemServico {
  id: string
  empresa_id: string
  chamado_id: string
  numero: string
  data_execucao: string
  tecnico_id: string | null
  subtotal: number
  desconto: number
  total: number
  pagamentos: PagamentoLinha[]
  status_pagamento: StatusPagamento
  valor_pago: number
  garantia: string | null
  observacoes: string | null
  comissao_percentual: number | null
  comissao_valor: number
  comissao_paga: boolean
  comissao_paga_em: string | null
  /** serviço dividido: o outro técnico (cada um ganha o próprio % sobre metade do total) */
  tecnico2_id?: string | null
  comissao2_percentual?: number | null
  comissao2_valor?: number
  comissao2_paga?: boolean
  comissao2_paga_em?: string | null
  /** outros técnicos/ajudantes que foram (texto, ex.: "Roger, Lucas") */
  equipe?: string | null
  /** texto livre do documento: "PAGAMENTO EFETUADO VIA BOLETO 11/08/2026" */
  dados_pagamento?: string | null
  /** serviço terceirizado (uso interno, não vai pro cliente) */
  terceiro_nome?: string | null
  terceiro_valor?: number | null
  aluguel_maquina?: number | null
  /** o que fica pra empresa: total − terceiro − aluguel (calculado pelo banco) */
  valor_empresa?: number
  token_publico?: string
  assinado_em?: string | null
  assinado_nome?: string | null
  created_at: string
}

export interface OsItem {
  id: string
  os_id: string
  servico_id: string | null
  descricao: string
  quantidade: number
  unidade: string
  valor_unitario: number
  total: number
  ordem: number
}

/** Retorno de buscar_por_telefone (detecção de duplicado). */
export interface FichaTelefone {
  telefone: string | null
  cliente: Cliente | null
  negativado: boolean
  chamados: Array<{
    id: string
    numero: string
    status: StatusChamado
    data_contato: string
    hora_contato: string
    created_at: string
    problema: string | null
    bairro: string | null
    cidade: string | null
    atendente_nome: string | null
    praca: string
    marca: string
    praca_id: string
    marca_id: string
  }>
}

export interface ResumoPraca {
  praca_id: string
  praca: string
  marca_id: string
  marca: string
  chamados: number
  em_chamado: number
  orcamentos: number
  agendados: number
  no_local: number
  executados: number
  terceirizados: number
  cancelados: number
  /** parte da empresa nos serviços passados a parceiros */
  receita_terceirizado: number
  faturado: number
  recebido: number
  a_receber: number
  os_qtd: number
  /** do faturado/os_qtd: o que veio de chamados de antes do período */
  faturado_anteriores: number
  os_anteriores: number
  ticket_medio: number
  taxa_conversao: number
}

export type DimensaoRanking = 'atendente' | 'tecnico' | 'praca' | 'marca' | 'servico'

export interface LinhaRanking {
  chave: string
  nome: string | null
  chamados: number
  executados: number
  faturado: number
  ticket_medio: number
  taxa_conversao: number
}

/** Onde a atendente está trabalhando agora (praça → site/marca). */
export interface Contexto {
  praca_id: string
  marca_id: string
}
