import os
import json
import datetime
from flask import render_template, jsonify, request, Response
from Bio.Blast import NCBIWWW
from Bio.Blast import NCBIXML
from Bio.Seq import Seq
import io
import ssl

# Fix para erros de SSL no NCBI
try:
    _create_unverified_https_context = ssl._create_unverified_context
except AttributeError:
    pass
else:
    ssl._create_default_https_context = _create_unverified_https_context

# ======================================================
# LÓGICA DE ARMAZENAMENTO LOCAL (JSON)
# ======================================================
BASE_DIR = os.path.abspath(os.path.dirname(__file__))
DATA_DIR = os.path.join(BASE_DIR, 'data')

# Garante que a pasta 'data' existe
if not os.path.exists(DATA_DIR):
    os.makedirs(DATA_DIR)

def ler_json(nome_tabela):
    caminho = os.path.join(DATA_DIR, f"{nome_tabela}.json")
    if not os.path.exists(caminho):
        return []
    with open(caminho, 'r', encoding='utf-8') as f:
        try:
            return json.load(f)
        except json.JSONDecodeError:
            return []

def escrever_json(nome_tabela, dados):
    caminho = os.path.join(DATA_DIR, f"{nome_tabela}.json")
    with open(caminho, 'w', encoding='utf-8') as f:
        json.dump(dados, f, ensure_ascii=False, indent=4)

def gerar_novo_id(lista_dados):
    if not lista_dados:
        return 1
    return max(item.get('id', 0) for item in lista_dados) + 1

# ======================================================
# ROTAS DA APLICAÇÃO
# ======================================================
def init_routes(app):
    
    @app.route('/')
    @app.route('/dashboard')
    def dashboard():
        return render_template('dashboard.html')

    @app.route('/editor')
    def editor():
        return render_template('editor.html')

    @app.route('/api/ping')
    def ping():
        return {"status": "ok", "mensagem": "Backend de Arquivos Locais a funcionar!"}

    # === ROTAS DE FAMÍLIAS ===
    @app.route('/api/familias', methods=['GET', 'POST'])
    def gerenciar_familias_base():
        familias = ler_json('familias')
        if request.method == 'GET':
            # Ordena alfabeticamente
            return jsonify(sorted(familias, key=lambda x: x['nome'])), 200
            
        elif request.method == 'POST':
            dados = request.get_json()
            if not dados or not dados.get('nome'):
                return jsonify({'erro': 'O nome da família é obrigatório.'}), 400
                
            nova_familia = {
                "id": gerar_novo_id(familias),
                "nome": dados['nome'],
                "descricao": dados.get('descricao', '')
            }
            familias.append(nova_familia)
            escrever_json('familias', familias)
            return jsonify({"mensagem": "Família criada!", "dados": nova_familia}), 201

    @app.route('/api/familias/<int:id_fam>', methods=['PUT', 'DELETE'])
    def gerenciar_familia_id(id_fam):
        familias = ler_json('familias')
        idx = next((i for i, f in enumerate(familias) if f['id'] == id_fam), None)
        
        if idx is None: return jsonify({"erro": "Família não encontrada"}), 404

        if request.method == 'PUT':
            dados = request.get_json()
            familias[idx]['nome'] = dados['nome']
            familias[idx]['descricao'] = dados.get('descricao', '')
            escrever_json('familias', familias)
            return jsonify({"mensagem": "Atualizada!"}), 200
            
        elif request.method == 'DELETE':
            genes = ler_json('genes')
            # Verifica se há genes a usar esta família antes de apagar
            if any(g.get('familia_id') == id_fam for g in genes):
                return jsonify({"erro": "Há genes vinculados a esta família"}), 400
                
            familias.pop(idx)
            escrever_json('familias', familias)
            return jsonify({"mensagem": "Excluída!"}), 200

    # === ROTAS DE ORGANISMOS ===
    @app.route('/api/organismos', methods=['GET', 'POST'])
    def gerenciar_organismos_base():
        organismos = ler_json('organismos')
        if request.method == 'GET':
            return jsonify(sorted(organismos, key=lambda x: x['nome'])), 200
            
        elif request.method == 'POST':
            dados = request.get_json()
            novo_org = {
                "id": gerar_novo_id(organismos),
                "nome": dados['nome']
            }
            organismos.append(novo_org)
            escrever_json('organismos', organismos)
            return jsonify({"mensagem": "Criado!", "dados": novo_org}), 201

    @app.route('/api/organismos/<int:id_org>', methods=['PUT', 'DELETE'])
    def gerenciar_organismo_id(id_org):
        organismos = ler_json('organismos')
        idx = next((i for i, o in enumerate(organismos) if o['id'] == id_org), None)
        
        if idx is None: return jsonify({"erro": "Não encontrado"}), 404

        if request.method == 'PUT':
            dados = request.get_json()
            organismos[idx]['nome'] = dados['nome']
            escrever_json('organismos', organismos)
            return jsonify({"mensagem": "Atualizado!"}), 200
            
        elif request.method == 'DELETE':
            genes = ler_json('genes')
            if any(g.get('organismo_id') == id_org for g in genes):
                return jsonify({"erro": "Há genes vinculados a este organismo"}), 400
            organismos.pop(idx)
            escrever_json('organismos', organismos)
            return jsonify({"mensagem": "Excluído!"}), 200

    # === ROTAS DE GENES ===
    @app.route('/api/dashboard_genes', methods=['GET'])
    def listar_genes_dashboard():
        genes = ler_json('genes')
        organismos = {org['id']: org for org in ler_json('organismos')}
        familias = {fam['id']: fam for fam in ler_json('familias')}
        
        # Simula o JOIN que o Supabase fazia
        genes_formatados = []
        # Ordena do mais recente para o mais antigo (por ID inverso)
        for gene in sorted(genes, key=lambda x: x['id'], reverse=True):
            gene_novo = dict(gene)
            org = organismos.get(gene.get('organismo_id'))
            fam = familias.get(gene.get('familia_id'))
            
            gene_novo['organismos'] = {"id": org['id'], "nome": org['nome']} if org else None
            gene_novo['familias_multigenicas'] = {"id": fam['id'], "nome": fam['nome']} if fam else None
            
            genes_formatados.append(gene_novo)
            
        return jsonify(genes_formatados), 200

    @app.route('/api/salvar_gene', methods=['POST'])
    def salvar_gene():
        dados = request.get_json()
        if not dados or not dados.get('sequencia_bruta'):
            return jsonify({"erro": "A sequência de DNA é obrigatória."}), 400
            
        genes = ler_json('genes')
        novo_gene = {
            "id": gerar_novo_id(genes),
            "nome": dados.get("nome", "Gene Desconhecido"),
            "organismo_id": dados.get("organismo_id"),
            "montagem_referencia": dados.get("montagem_genoma", ""),
            "regiao_genomica": dados.get("posicao_genoma", ""),
            "cabecalho_fasta": dados.get("cabecalho_fasta", ""),
            "sequencia_bruta": dados.get("sequencia_bruta", ""),
            "proteina_validada": dados.get("proteina_validada", ""),
            "familia_id": dados.get("familia_id"),
            "anotacoes": dados.get("anotacoes", []), # Anotações guardadas diretamente no JSON do gene!
            "criado_em": datetime.datetime.now().isoformat()
        }
        
        genes.append(novo_gene)
        escrever_json('genes', genes)
        
        return jsonify({"mensagem": "Gene salvo no ficheiro local com sucesso!"}), 201

    @app.route('/api/genes/<int:id_gene>', methods=['GET', 'PUT', 'DELETE'])
    def gerenciar_gene_id(id_gene):
        genes = ler_json('genes')
        idx = next((i for i, g in enumerate(genes) if g['id'] == id_gene), None)
        
        if request.method == 'GET':
            if idx is None: return jsonify({'erro': 'Gene não encontrado.'}), 404
            return jsonify(genes[idx]), 200
            
        elif request.method == 'PUT':
            if idx is None: return jsonify({'erro': 'Gene não encontrado.'}), 404
            dados = request.get_json()
            
            # Preserva os dados antigos que não vieram no PUT (como id e criado_em)
            gene_atualizado = genes[idx]
            gene_atualizado.update({
                "nome": dados.get("nome"),
                "organismo_id": dados.get("organismo_id"),
                "montagem_referencia": dados.get("montagem_genoma", ""),
                "regiao_genomica": dados.get("posicao_genoma", ""),
                "cabecalho_fasta": dados.get("cabecalho_fasta", ""),
                "sequencia_bruta": dados.get("sequencia_bruta", ""),
                "proteina_validada": dados.get("proteina_validada", ""),
                "familia_id": dados.get("familia_id"),
                "anotacoes": dados.get("anotacoes", [])
            })
            genes[idx] = gene_atualizado
            escrever_json('genes', genes)
            return jsonify({"mensagem": "Gene atualizado localmente!"}), 200

        elif request.method == 'DELETE':
            if idx is not None:
                genes.pop(idx)
                escrever_json('genes', genes)
            return jsonify({"mensagem": "Gene apagado do ficheiro!"}), 200

    @app.route('/api/download_fasta/<int:familia_id>/<tipo>', methods=['GET'])
    def download_fasta(familia_id, tipo):
        genes = ler_json('genes')
        familias = {f['id']: f['nome'] for f in ler_json('familias')}
        
        if familia_id == 0:
            genes_alvo = [g for g in genes if g.get('familia_id') is None]
            nome_familia = "Sem_Familia"
        else:
            genes_alvo = [g for g in genes if g.get('familia_id') == familia_id]
            nome_familia = familias.get(familia_id, f"Familia_{familia_id}").replace(" ", "_")
            
        if not genes_alvo:
            return "Nenhum gene encontrado para esta família.", 404
            
        fasta_content = ""
        for gene in genes_alvo:
            nome = gene.get('nome', 'Desconhecido')
            cabecalho = f">{nome} | ID:{gene['id']} | Familia:{nome_familia}"
            
            if tipo == 'dna':
                seq = gene.get('sequencia_bruta', '')
                if seq: fasta_content += f"{cabecalho} | DNA\\n{seq}\\n\\n"
            elif tipo == 'proteina':
                seq = gene.get('proteina_validada', '')
                if seq: fasta_content += f"{cabecalho} | Proteina\\n{seq}\\n\\n"
            elif tipo == 'mrna':
                seq_bruta = gene.get('sequencia_bruta', '')
                anotacoes = sorted(gene.get('anotacoes', []), key=lambda x: x['inicio'])
                mrna_seq = ""
                for feat in anotacoes:
                    if feat['tipo'] in ['exon', 'utr']:
                        mrna_seq += seq_bruta[feat['inicio']:feat['fim']]
                if mrna_seq: fasta_content += f"{cabecalho} | mRNA Maduro\\n{mrna_seq}\\n\\n"
                
        if not fasta_content.strip():
            return "Nenhuma sequência disponível para o formato solicitado.", 404
            
        return Response(fasta_content, mimetype="text/plain", 
                       headers={"Content-disposition": f"attachment; filename={nome_familia}_{tipo}.fasta"})

    # === ROTAS DE BIOINFORMÁTICA PURAS (Sem alteração) ===
    @app.route('/api/rodar_blast', methods=['POST'])
    def rodar_blast():
        try:
            data = request.get_json()
            sequencia_pura = data['sequencia'].upper()
            grupo = data.get('grupo', 'todos')

            entrez_queries = {
                'plantas': 'txid33090[Orgn]',
                'monocots': 'txid4447[Orgn]',
                'eudicots': 'txid71240[Orgn]'
            }
            filtro_ncbi = entrez_queries.get(grupo, None)

            # Adicionamos megablast=True para forçar a procura por "Highly similar sequences"
            result_handle = NCBIWWW.qblast("blastn", "nt", sequencia_pura, entrez_query=filtro_ncbi, megablast=True)
            blast_xml = result_handle.read()
            result_handle.close()

            blast_record = NCBIXML.read(io.StringIO(blast_xml))
            resultados_formatados = []
            
            for alignment in blast_record.alignments[:10]:
                lista_hsps = []
                for hsp_idx, hsp in enumerate(alignment.hsps):
                    q_seq, m_seq, s_seq = str(hsp.query), str(hsp.match), str(hsp.sbjct)
                    fatias = []
                    for i in range(0, len(q_seq), 60):
                        fim = i + 60
                        fatias.append({
                            'query_start': hsp.query_start + i, 'query_seq': q_seq[i:fim], 'query_end': hsp.query_start + min(fim, len(q_seq)) - 1,
                            'match_seq': m_seq[i:fim],
                            'sbjct_start': hsp.sbjct_start + i, 'sbjct_seq': s_seq[i:fim], 'sbjct_end': hsp.sbjct_start + min(fim, len(s_seq)) - 1
                        })
                    lista_hsps.append({
                        'range_num': hsp_idx + 1, 'score': hsp.bits, 'e_value': hsp.expect,
                        'identidade': f"{(hsp.identities / hsp.align_length) * 100:.1f}%" if hsp.align_length else "0%",
                        'query_start_absoluto': hsp.query_start, 'fatias': fatias
                    })

                lista_hsps = sorted(lista_hsps, key=lambda x: x['query_start_absoluto'])
                if not lista_hsps: continue
                for novo_idx, r in enumerate(lista_hsps): r['range_num'] = novo_idx + 1

                resultados_formatados.append({
                    'definicao': alignment.title, 'acesso': alignment.accession,     
                    'score_maximo': alignment.hsps[0].bits if alignment.hsps else 0,
                    'e_value_minimo': alignment.hsps[0].expect if alignment.hsps else 999,
                    'ranges': lista_hsps  
                })

            return jsonify({'mensagem': 'BLAST executado com sucesso!', 'resultados': resultados_formatados}), 200
        except Exception as e:
            return jsonify({'erro': f'Falha interna no servidor: {str(e)}'}), 500
        
    @app.route('/api/traduzir_proteina', methods=['POST'])
    def traduzir_proteina():
        try:
            data = request.get_json()
            mrna_bruto = data['mrna'].upper()
            seq_dna = Seq(mrna_bruto)

            frame_1 = seq_dna.translate(to_stop=False)
            frame_2 = seq_dna[1:].translate(to_stop=False) if len(seq_dna) > 3 else ""
            frame_3 = seq_dna[2:].translate(to_stop=False) if len(seq_dna) > 4 else ""

            return jsonify({'frame_1': str(frame_1), 'frame_2': str(frame_2), 'frame_3': str(frame_3)}), 200
        except Exception as e:
            return jsonify({'erro': f'Falha ao traduzir: {str(e)}'}), 500