document.addEventListener('DOMContentLoaded', () => {
    
    // 1. Inicializa o Quill
    const quill = new Quill('#dna-editor', {
        modules: {
            toolbar: false // Desliga a barra padrão do Quill
        },
        theme: 'snow',
        placeholder: 'Cole ou digite sua sequência livremente aqui...'
    });

    // 1.5 FORÇA BRUTA NO COLAR: Impede que o Quill crie blocos de código
    quill.root.addEventListener('paste', (e) => {
        e.preventDefault(); // Cancela o colar padrão do Quill
        
        // Pega apenas o texto puro (sem formatação) da área de transferência
        const textoPuro = (e.originalEvent || e).clipboardData.getData('text/plain');
        
        // Descobre onde o cursor do mouse está piscando
        const range = quill.getSelection(true);
        
        // Insere o texto puro exatamente onde o cursor está
        quill.insertText(range.index, textoPuro);
        
        // Move o cursor para o final do texto que acabou de ser colado
        quill.setSelection(range.index + textoPuro.length);
    });

    // 2. Faz nossos botões pintarem o texto
    // Usamos cores hexadecimais para depois saber quem é quem
    document.querySelector('.ql-exon').addEventListener('click', (e) => {
        e.preventDefault();
        quill.format('background', '#0ee25b');
    });

    document.querySelector('.ql-intron').addEventListener('click', (e) => {
        e.preventDefault();
        quill.format('background', '#bfc0c2');
    });

    document.querySelector('.ql-utr').addEventListener('click', (e) => {
        e.preventDefault();
        quill.format('background', '#b277d4');
    });

    // Remove a cor da seleção
    document.querySelector('.ql-clean').addEventListener('click', (e) => {
        e.preventDefault();
        quill.format('background', false); 
    });

    // 3. Ferramenta para remover quebras de linha (Protegendo o Cabeçalho)
    document.getElementById('btn-remover-quebras').addEventListener('click', (e) => {
        e.preventDefault();
        
        const texto = quill.getText();
        let quebrasRemovidas = 0;
        let limiteDeProtecao = 0; 

        // Se começa com '>', encontra a primeira quebra de linha e protege ela
        if (texto.trim().startsWith('>')) {
            limiteDeProtecao = texto.indexOf('\n');
            if (limiteDeProtecao === -1) limiteDeProtecao = 0;
        }

        // Roda de trás pra frente, parando antes da quebra do cabeçalho
        for (let i = texto.length - 2; i > limiteDeProtecao; i--) {
            if (texto[i] === '\n') {
                quill.deleteText(i, 1); 
                quebrasRemovidas++;
            }
        }

        if (quebrasRemovidas > 0) {
            alert(`✅ Sucesso! A sequência foi unida (${quebrasRemovidas} quebras removidas).`);
        } else {
            alert("A sequência já está contínua e sem quebras de linha adicionais.");
        }
    });

    
    // =========================================================
    // LÓGICA DE EDIÇÃO: CARREGAR GENE EXISTENTE
    // =========================================================
    const urlParams = new URLSearchParams(window.location.search);
    const geneIdParaEditar = urlParams.get('id');

    if (geneIdParaEditar) {
        // Altera o título da página para dar feedback visual
        document.querySelector('.topbar h2').innerHTML = `<a href="/dashboard">Anotador</a> - Editando Gene #${geneIdParaEditar}`;
        carregarGeneParaEdicao(geneIdParaEditar);
    }

    async function carregarGeneParaEdicao(id) {
        try {
            const response = await fetch(`/api/genes/${id}`);
            if (!response.ok) throw new Error("Erro ao buscar dados do gene.");
            const gene = await response.json();

            // 1. Preenche a Ficha de Anotação (Metadados)
            document.getElementById('inp-nome-gene').value = gene.nome || '';
            document.getElementById('inp-montagem').value = gene.montagem_referencia || '';
            document.getElementById('inp-posicao').value = gene.regiao_genomica || '';
            document.getElementById('txt-proteina-validada').value = gene.proteina_validada || '';

            // Aguarda os selects carregarem para poder setar os valores
            await Promise.all([carregarOrganismos(), carregarFamilias()]);
            if (gene.organismo_id) document.getElementById('inp-organismo').value = gene.organismo_id;
            if (gene.familia_id) document.getElementById('inp-familia').value = gene.familia_id;

            // 2. Preenche o Editor Quill com a Sequência
            const textoCompleto = gene.cabecalho_fasta 
                ? `${gene.cabecalho_fasta}\n${gene.sequencia_bruta}` 
                : gene.sequencia_bruta;
            
            quill.setText(textoCompleto);

            // 3. Repinta as anotações visuais usando formatação de background
            const offsetCoordenadas = gene.cabecalho_fasta ? gene.cabecalho_fasta.length + 1 : 0;

            if (gene.anotacoes && gene.anotacoes.length > 0) {
                gene.anotacoes.forEach(anotacao => {
                    let corBg = false;
                    if (anotacao.tipo === 'exon') corBg = '#0ee25b';
                    if (anotacao.tipo === 'intron') corBg = '#bfc0c2';
                    if (anotacao.tipo === 'utr') corBg = '#b277d4';

                    if (corBg) {
                        const inicioReal = anotacao.inicio + offsetCoordenadas;
                        const tamanho = anotacao.fim - anotacao.inicio;
                        quill.formatText(inicioReal, tamanho, { background: corBg });
                    }
                });
            }
        } catch (error) {
            alert(`Falha ao carregar modo de edição: ${error.message}`);
        }
    }

    // 4. Botão de Salvar e Extração Matemática (Separando DNA do Cabeçalho e Metadados)
    const btnSalvar = document.getElementById('btn-salvar');
    
    btnSalvar.addEventListener('click', async () => {
        // Captura os elementos do novo formulário limpo
        const inpNomeGene = document.getElementById('inp-nome-gene');
        const inpOrganismo = document.getElementById('inp-organismo');
        const inpMontagem = document.getElementById('inp-montagem');
        const inpPosicao = document.getElementById('inp-posicao');
        const txtProteinaValidada = document.getElementById('txt-proteina-validada');
        const inpFamilia = document.getElementById('inp-familia');

        // Validação obrigatória da Ficha
        if (!inpNomeGene.value.trim() || !inpOrganismo.value ) {
            alert("⚠️ Faltam dados na Ficha de Anotação! Preencha Nome do Gene e Organismo.");
            return;
        }

        const textoCompleto = quill.getText();
        
        let cabecalho = "";
        let sequenciaBruta = textoCompleto.trim();
        let offsetCoordenadas = 0;

        // Separa o cabeçalho da sequência se existir
        if (textoCompleto.trim().startsWith('>')) {
            const primeiraQuebra = textoCompleto.indexOf('\n');
            if (primeiraQuebra !== -1) {
                cabecalho = textoCompleto.substring(0, primeiraQuebra).trim();
                sequenciaBruta = textoCompleto.substring(primeiraQuebra + 1).trim();
                offsetCoordenadas = primeiraQuebra + 1;
            } else {
                cabecalho = textoCompleto.trim();
                sequenciaBruta = "";
            }
        }

        if (!sequenciaBruta) {
            alert("A sequência de DNA no editor não pode estar vazia!");
            return;
        }

        const delta = quill.getContents();
        let cursor = 0;
        let anotacoesExtraidas = [];

        delta.ops.forEach(op => {
            let tamanho = typeof op.insert === 'string' ? op.insert.length : 1;
            
            if (op.attributes && op.attributes.background) {
                let tipo = 'desconhecido';
                if (op.attributes.background === '#0ee25b') tipo = 'exon';
                if (op.attributes.background === '#bfc0c2') tipo = 'intron';
                if (op.attributes.background === '#b277d4') tipo = 'utr';

                let inicioCorrigido = cursor - offsetCoordenadas;
                let fimCorrigido = (cursor + tamanho) - offsetCoordenadas;

                if (fimCorrigido > 0) {
                    anotacoesExtraidas.push({
                        tipo: tipo,
                        inicio: Math.max(0, inicioCorrigido),
                        fim: fimCorrigido
                    });
                }
            }
            cursor += tamanho; 
        });

        // Tratamento numérico para o ID da Família (se vazio, envia nulo para o banco)
        const familiaIdStr = inpFamilia.value;
        const familiaId = familiaIdStr ? parseInt(familiaIdStr) : null;

        const organismoIdStr = inpOrganismo.value;
        const organismoId = organismoIdStr ? parseInt(organismoIdStr) : null;

        // Constrói o JSON robusto para o banco de dados
        const payload = {
            cabecalho_fasta: cabecalho,
            sequencia_bruta: sequenciaBruta,
            nome: inpNomeGene.value.trim(), 
            organismo_id: organismoId,
            montagem_genoma: inpMontagem.value.trim(),
            posicao_genoma: inpPosicao.value.trim() || null,
            proteina_validada: txtProteinaValidada.value.trim().toUpperCase() || null,
            familia_id: familiaId,
            anotacoes: anotacoesExtraidas 
        };

        console.log("Enviando Payload Final para o banco:", payload);

        btnSalvar.textContent = "Salvando...";
        btnSalvar.disabled = true;

        const metodoHttp = geneIdParaEditar ? 'PUT' : 'POST';
        const urlFetch = geneIdParaEditar ? `/api/genes/${geneIdParaEditar}` : '/api/salvar_gene';

        try {
            const response = await fetch(urlFetch, {
                method: metodoHttp,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await response.json();
            
            if (response.ok) {
                alert(geneIdParaEditar ? "Edição salva com sucesso!" : "Gene salvo com sucesso: " + data.mensagem);
                window.location.href = '/dashboard';
            } else {
                alert("Erro ao salvar: " + data.erro);
            }
            
        } catch (error) {
            alert("Erro de comunicação com o servidor.");
        } finally {
            btnSalvar.textContent = "Salvar";
            btnSalvar.disabled = false;
        }
    });


    // =========================================================
    // LÓGICA DO PAINEL DIREITO: CONTROLADORES GERAIS DO COMPORTAMENTO
    // =========================================================
    const btnRodarBlast = document.getElementById('btn-rodar-blast');
    const blastStatus = document.getElementById('blast-status');
    const blastResultsList = document.getElementById('blast-results-list');

    // Função auxiliar para pegar e purificar a sequência inteira do editor
    function obterSequenciaCompletaPura() {
        let textoTotal = quill.getText().trim();
        if (!textoTotal) return "";

        if (textoTotal.startsWith('>')) {
            const linhas = textoTotal.split('\n');
            textoTotal = linhas.slice(1).join('');
        }

        return textoTotal.replace(/[^A-Za-z]/g, '');
    }

    // Monitora o editor: se tiver texto, habilita os botões do BLAST
    quill.on('text-change', () => {
        const sequenciaPura = obterSequenciaCompletaPura();
        
        if (btnRodarBlast && blastStatus) {
            if (sequenciaPura.length >= 10) { 
                btnRodarBlast.disabled = false;
                blastStatus.innerHTML = `<strong>Sequência Pronta:</strong> ${sequenciaPura.length} pb prontas para o alinhamento total.`;
                blastStatus.style.borderColor = "#2ecc71";
            } else {
                btnRodarBlast.disabled = true;
                blastStatus.innerHTML = `Insira ou cole uma sequência de nucleotídeos no editor ao lado para habilitar o BLAST.`;
                blastStatus.style.borderColor = "#ccc";
            }
        }
    });

    // Função global anexada à window para abrir/fechar as sanfona principais da barra lateral
    window.toggleToolSection = function(sectionId) {
        const section = document.getElementById(sectionId);
        if (!section) return;
        
        document.querySelectorAll('.tool-content').forEach(content => {
            if (content.id !== sectionId) {
                content.classList.remove('active');
            }
        });
        
        section.classList.toggle('active');
    };

    // =========================================================
    // EXECUÇÃO DA FERRAMENTA: ALINHAMENTO BLAST
    // =========================================================
    if (btnRodarBlast) {
        btnRodarBlast.addEventListener('click', async () => {
            const sequenciaParaBlast = obterSequenciaCompletaPura();
            if (!sequenciaParaBlast) return;

            const filtroOrgElement = document.getElementById('blast-filtro-org');
            const grupoSelecionado = filtroOrgElement ? filtroOrgElement.value : 'todos';

            btnRodarBlast.disabled = true;
            if (blastResultsList) blastResultsList.style.display = "none";

            btnRodarBlast.disabled = true;
            if (blastResultsList) blastResultsList.style.display = "none";
            if (blastStatus) {
                blastStatus.style.borderColor = "#3498db";
                blastStatus.innerHTML = `
                    <div class="spinner"></div>
                    <p>Conectando aos servidores do NCBI...</p>
                    <p style="font-size: 11px; color: #94a3b8; margin-top: 5px;">Alinhando a sequência completa (${sequenciaParaBlast.length} pb). Isso pode levar alguns minutos.</p>
                `;
            }

            try {
                const response = await fetch('/api/rodar_blast', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ sequencia: sequenciaParaBlast,
                        grupo: grupoSelecionado })
                });
                
                if (!response.ok) {
                    const textoErro = await response.text();
                    console.error("HTML de erro retornado pelo Flask:", textoErro);
                    throw new Error(`Erro ${response.status} no servidor Flask.`);
                }

                const data = await response.json();

                if (blastStatus) blastStatus.innerHTML = `BLAST concluído. Encontrados ${data.resultados.length} hits significativos.`;
                if (blastResultsList) {
                    blastResultsList.innerHTML = ""; 
                    
                    if (data.resultados.length === 0) {
                        blastResultsList.innerHTML = "<p style='text-align:center; padding:20px; color:#777;'>Nenhum alinhamento significativo encontrado no NCBI.</p>";
                    } else {
                        data.resultados.forEach(hit => {
                            const card = document.createElement('div');
                            card.className = "blast-card";
                            
                            let hspHtmlAcumulado = "";
                            
                            // =======================================================
                            // NOVO: CONSTRUÇÃO DO GRÁFICO DE COBERTURA
                            // =======================================================
                            const tamanhoTotal = sequenciaParaBlast.length;
                            let graficoHtml = `
                                <div class="blast-graphic-container" style="margin-bottom: 20px; padding-bottom: 15px; border-bottom: 1px dashed #334155;">
                                    <p style="font-size: 11px; color: #94a3b8; margin-bottom: 8px;">
                                        <strong>Mapa de Cobertura na Query (${tamanhoTotal} pb):</strong> 
                                        <span style="font-weight:normal;">Passe o mouse para ver as posições.</span>
                                    </p>
                                    
                                    <div style="position: relative; width: 100%; height: 14px; background-color: #0f172a; border-radius: 4px; overflow: hidden; border: 1px solid #334155;">
                            `;
                            
                            hit.ranges.forEach(range => {
                                let fatiasHtml = "";
                                
                                // --- Cálculos para o Gráfico ---
                                const startAbsoluto = range.query_start_absoluto;
                                // Pega o final do range olhando a última fatia
                                const endAbsoluto = range.fatias[range.fatias.length - 1].query_end;
                                
                                // Regra de três para posicionar as barrinhas coloridas
                                const leftPct = (startAbsoluto / tamanhoTotal) * 100;
                                const widthPct = ((endAbsoluto - startAbsoluto + 1) / tamanhoTotal) * 100;
                                
                                graficoHtml += `
                                    <div title="Range ${range.range_num}: ${startAbsoluto} a ${endAbsoluto}" 
                                         style="position: absolute; left: ${leftPct}%; width: ${widthPct}%; height: 100%; background-color: #10b981; opacity: 0.85; cursor: help; border-radius: 2px;">
                                    </div>
                                `;
                                // -------------------------------
                                
                                // O restante das fatias em texto contínua igual
                                range.fatias.forEach(fatia => {
                                    fatiasHtml += `
                                        <table class="blast-align-table">
                                            <tr>
                                                <td class="row-label">Query</td>
                                                <td class="row-coord">${fatia.query_start}</td>
                                                <td class="row-seq">${fatia.query_seq}</td>
                                                <td class="row-coord">${fatia.query_end}</td>
                                            </tr>
                                            <tr>
                                                <td class="row-label"></td>
                                                <td class="row-coord"></td>
                                                <td class="row-match">${fatia.match_seq}</td>
                                                <td class="row-coord"></td>
                                            </tr>
                                            <tr>
                                                <td class="row-label">Sbjct</td>
                                                <td class="row-coord">${fatia.sbjct_start}</td>
                                                <td class="row-seq">${fatia.sbjct_seq}</td>
                                                <td class="row-coord">${fatia.sbjct_end}</td>
                                            </tr>
                                        </table>
                                    `;
                                });

                                hspHtmlAcumulado += `
                                    <div class="hsp-block">
                                        <div class="hsp-header">
                                            📍 Range ${range.range_num} | Identidade: ${range.identidade} | Score: ${range.score} | E-value: ${range.e_value}
                                        </div>
                                        <div class="hsp-alignment-body">
                                            ${fatiasHtml}
                                        </div>
                                    </div>
                                `;
                            });

                            // Fecha o contêiner do gráfico e adiciona os rótulos numéricos embaixo
                            graficoHtml += `
                                    </div>
                                    <div style="display: flex; justify-content: space-between; font-size: 10px; color: #64748b; margin-top: 3px; font-family: monospace;">
                                        <span>1</span>
                                        <span>${tamanhoTotal}</span>
                                    </div>
                                </div>
                            `;

                            card.innerHTML = `
                                <div class="blast-card-header" style="cursor: pointer; padding-bottom: 5px;">
                                    <h4>${hit.definicao}</h4>
                                    <p><strong>Acesso:</strong> ${hit.acesso}</p>
                                    <div class="blast-meta">
                                        <span class="score">Max Score: ${hit.score_maximo}</span>
                                        <span class="e-value">Min E-value: ${hit.e_value_minimo}</span>
                                    </div>
                                </div>
                                <div class="blast-alignment-details" style="cursor: text;">
                                    ${graficoHtml} ${hspHtmlAcumulado}
                                </div>
                            `;
                            
                            // Agora adicionamos o evento de clique APENAS no cabeçalho, e não mais no card inteiro
                            const cardHeader = card.querySelector('.blast-card-header');
                            cardHeader.addEventListener('click', (e) => {
                                // Opcional: mantém a trava caso a pessoa selecione texto dentro do próprio cabeçalho
                                if (window.getSelection().toString()) return; 
                                card.classList.toggle('active');
                            });

                            blastResultsList.appendChild(card);
                        });
                    }
                    blastResultsList.style.display = "block";
                }

            } catch (error) {
                if (blastStatus) {
                    blastStatus.style.borderColor = "#e74c3c";
                    blastStatus.innerHTML = `Erro no BLAST: ${error.message}<br><button id="btn-retry-blast" style="margin-top:10px; padding:2px 5px; cursor:pointer;">Tentar Novamente</button>`;
                    
                    document.getElementById('btn-retry-blast').addEventListener('click', () => {
                        btnRodarBlast.click();
                    });
                }
            } finally {
                btnRodarBlast.disabled = false;
            }
        });
    }

    // =========================================================
    // EXECUÇÃO DA FERRAMENTA: mRNA MADURO (SPLICING COMPUTACIONAL)
    // =========================================================
    const btnDeduzirMrna = document.getElementById('btn-deduzir-mrna');
    const mrnaResultado = document.getElementById('mrna-resultado');

    if (btnDeduzirMrna) {
        btnDeduzirMrna.addEventListener('click', () => {
            const delta = quill.getContents();
            let mrnaAcumulado = "";
            
            delta.ops.forEach(op => {
                if (typeof op.insert === 'string' && op.attributes && op.attributes.background) {
                    const cor = op.attributes.background;
                    if (cor === '#0ee25b' || cor === '#b277d4') {
                        mrnaAcumulado += op.insert.replace(/[^A-Za-z]/g, '');
                    }
                }
            });

            if (mrnaAcumulado.length > 0 && mrnaResultado) {
                mrnaResultado.innerHTML = `>mRNA (${mrnaAcumulado.length} pb) <br/> ${mrnaAcumulado.toUpperCase()}`;
                mrnaResultado.style.display = "block";
            } else {
                alert("⚠️ Nenhuma região de Éxon ou UTR foi marcada na sequência ainda!");
                if (mrnaResultado) mrnaResultado.style.display = "none";
            }
        });
    }

    // =========================================================
    // EXECUÇÃO DA FERRAMENTA: TRADUÇÃO PARA PROTEÍNA (COM ALINHAMENTO)
    // =========================================================
    const btnTraduzirProteina = document.getElementById('btn-traduzir-proteina');
    const proteinaResultado = document.getElementById('proteina-resultado');
    const chkMostrarCodons = document.getElementById('chk-mostrar-codons');

    // Variáveis de cache: guarda os dados para alterar a visualização sem chamar o servidor de novo
    let cacheTraducao = null;
    let cacheMrna = "";

    // =========================================================
    // HACK DA ÁREA DE TRANSFERÊNCIA (CÓPIA CONTÍNUA DO DNA)
    // =========================================================
    if (proteinaResultado) {
        proteinaResultado.addEventListener('copy', (e) => {
            // Pega o que o usuário tentou copiar
            const selecaoOriginal = window.getSelection().toString();
            
            if (selecaoOriginal) {
                // Remove todos os espaços em branco, quebras de linha (\n) e retornos (\r)
                const textoLimpo = selecaoOriginal.replace(/[\s\n\r]+/g, '');
                
                // Força o texto limpo ir para a área de transferência do Windows/Mac
                e.clipboardData.setData('text/plain', textoLimpo);
                
                // Impede o navegador de colocar o texto quebrado original
                e.preventDefault(); 
            }
        });
    }

    // FUNÇÃO AUXILIAR: Monta a visualização normal (texto) ou alinhada (Flexbox) mantendo a ORF vermelha
    function renderizarTraducao(aaSeq, ntSeq, mostrarCodons) {
        let htmlResultado = "";
        let dentroDaOrf = false;

        if (mostrarCodons) {
            htmlResultado += '<div style="display: flex; flex-wrap: wrap; margin-top: 5px;">';
        }

        for (let i = 0; i < aaSeq.length; i++) {
            let aa = aaSeq[i];
            let codon = ntSeq.substring(i * 3, i * 3 + 3);

            let isStart = (aa === 'M' && !dentroDaOrf);
            if (isStart) dentroDaOrf = true;
            let isStop = (aa === '*' && dentroDaOrf);

            if (mostrarCodons) {
                let bgStyle = dentroDaOrf ? "background-color: #ef4444; color: white;" : "background-color: transparent; color: #38bdf8;";
                if (isStop) bgStyle = "background-color: #ef4444; color: white;"; 

                // TRUQUE VISUAL: Usamos span com inline-flex e removemos os espaços no código para os códons colarem 100%
                htmlResultado += `<span style="display: inline-flex; flex-direction: column; margin-bottom: 12px; margin-right: 0px;"><span style="color: #707274; font-size: 15px; font-family: 'Courier New', monospace; user-select: text;">${codon}</span><span style="${bgStyle} font-weight: bold; font-size: 16px; font-family: 'Courier New', monospace; text-align: center; width: 100%; display: block; user-select: none;">${aa}</span></span>`;
            } else {
                if (isStart) htmlResultado += `<span style="background-color: #ef4444; color: white; padding: 0 1px; border-radius: 2px; font-weight: bold;">M`;
                else if (isStop) htmlResultado += `*</span>`;
                else htmlResultado += aa;
            }

            if (isStop) dentroDaOrf = false; 
        }

        if (!mostrarCodons && dentroDaOrf) htmlResultado += `</span>`;
        if (mostrarCodons) htmlResultado += '</div>';

        return htmlResultado;
    }

    // FUNÇÃO DE RENDERIZAÇÃO: Pega o cache e desenha a tela baseada no Checkbox
    function atualizarTelaProteina() {
        if (!cacheTraducao || !proteinaResultado) return;
        
        const mostrarCodons = chkMostrarCodons ? chkMostrarCodons.checked : false;

        // Monta os 3 frames (lembrando de deslocar o mRNA em 1 e 2 bases para os frames secundários)
        const f1 = renderizarTraducao(cacheTraducao.frame_1, cacheMrna, mostrarCodons);
        const f2 = renderizarTraducao(cacheTraducao.frame_2, cacheMrna.substring(1), mostrarCodons);
        const f3 = renderizarTraducao(cacheTraducao.frame_3, cacheMrna.substring(2), mostrarCodons);

        proteinaResultado.innerHTML = `
<strong>Frame +1:</strong><br>${f1}<br>
<strong>Frame +2:</strong><br>${f2}<br>
<strong>Frame +3:</strong><br>${f3}
        `.trim();
    }

    // Listener: Se o usuário clicar no checkbox, troca a visualização na mesma hora
    if (chkMostrarCodons) {
        chkMostrarCodons.addEventListener('change', atualizarTelaProteina);
    }

    // Listener: Botão de disparo para o backend
    if (btnTraduzirProteina) {
        btnTraduzirProteina.addEventListener('click', async () => {
            const delta = quill.getContents();
            let mrnaParaTraducao = "";
            
            delta.ops.forEach(op => {
                if (typeof op.insert === 'string' && op.attributes && op.attributes.background) {
                    if (op.attributes.background === '#0ee25b' || op.attributes.background === '#b277d4') {
                        mrnaParaTraducao += op.insert.replace(/[^A-Za-z]/g, '');
                    }
                }
            });

            if (mrnaParaTraducao.length < 3) {
                alert("É necessário ter pelo menos um Éxon marcado para gerar o mRNA e traduzir!");
                return;
            }

            btnTraduzirProteina.disabled = true;
            if (proteinaResultado) {
                proteinaResultado.innerHTML = "Processando tradução biológica nos 3 frames...";
                proteinaResultado.style.display = "block";
            }

            try {
                const response = await fetch('/api/traduzir_proteina', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ mrna: mrnaParaTraducao })
                });

                if (!response.ok) {
                    const textoErro = await response.text();
                    throw new Error(`Erro ${response.status} na tradução.`);
                }

                // Salva o resultado no cache global
                cacheTraducao = await response.json();
                cacheMrna = mrnaParaTraducao;
                
                // Dispara a renderização inicial
                atualizarTelaProteina();

            } catch (error) {
                if (proteinaResultado) proteinaResultado.innerHTML = `Erro na tradução: ${error.message}`;
            } finally {
                btnTraduzirProteina.disabled = false;
            }
        });
    }

    // =========================================================
    // INTEGRAÇÃO COM O BANCO: CARREGAR FAMÍLIAS MULTIGÊNICAS
    // =========================================================
    async function carregarFamilias() {
        const selectFamilia = document.getElementById('inp-familia');
        if (!selectFamilia) return;

        try {
            const response = await fetch('/api/familias');
            const familias = await response.json();
            
            // Limpa o select e adiciona a opção padrão
            selectFamilia.innerHTML = '<option value="">Nenhuma / Não se aplica</option>';
            
            if (familias && familias.length > 0) {
                // Preenche o dropdown com o ID no value e o Nome no texto
                familias.forEach(fam => {
                    const option = document.createElement('option');
                    option.value = fam.id;
                    option.textContent = fam.nome;
                    selectFamilia.appendChild(option);
                });
            }
        } catch (error) {
            console.error("Erro ao carregar famílias:", error);
            selectFamilia.innerHTML = '<option value="">Erro ao conectar com o banco</option>';
        }
    }

    // =========================================================
    // INTEGRAÇÃO COM O BANCO: CARREGAR ORGANISMOS
    // =========================================================
    async function carregarOrganismos() {
        const selectOrganismo = document.getElementById('inp-organismo');
        if (!selectOrganismo) return;

        try {
            const response = await fetch('/api/organismos');
            const organismos = await response.json();
            
            selectOrganismo.innerHTML = '<option value="">Selecione um organismo...</option>';
            
            if (organismos && organismos.length > 0) {
                organismos.forEach(org => {
                    const option = document.createElement('option');
                    option.value = org.id; // Salva o ID no banco
                    option.textContent = org.nome; // Mostra o Nome para o usuário
                    selectOrganismo.appendChild(option);
                });
            }
        } catch (error) {
            console.error("Erro ao carregar organismos:", error);
            selectOrganismo.innerHTML = '<option value="">Erro ao conectar com o banco</option>';
        }
    }

    // Chama as funções de carregamento logo que a página abre
    carregarFamilias();
    carregarOrganismos();
});