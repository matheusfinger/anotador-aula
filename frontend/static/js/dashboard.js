document.addEventListener('DOMContentLoaded', () => {
    
    // Variável global para guardar os genes e permitir filtro rápido sem recarregar do servidor
    let todosOsGenes = [];

    // =========================================================
    // INICIALIZAÇÃO E CARREGAMENTO DE DADOS
    // =========================================================
    carregarGenes();
    carregarFiltrosEGerenciadores();

    // =========================================================
    // FUNÇÕES GLOBAIS DOS MODAIS
    // =========================================================
    window.abrirModal = function(idModal) {
        document.getElementById(idModal).classList.add('active');
    };

    window.fecharModal = function(idModal) {
        document.getElementById(idModal).classList.remove('active');
    };

    // Fecha o modal se o usuário clicar na área escura (fora da caixa)
    document.querySelectorAll('.modal-overlay').forEach(overlay => {
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) {
                overlay.classList.remove('active');
            }
        });
    });

    // =========================================================
    // CARREGAR E RENDERIZAR GENES (TABELA PRINCIPAL)
    // =========================================================
    async function carregarGenes() {
        const tbody = document.getElementById('tabela-genes-body');
        try {
            const response = await fetch('/api/dashboard_genes');
            const genes = await response.json();
            
            if (!response.ok) throw new Error(genes.erro);
            
            todosOsGenes = genes;
            renderizarTabelaGenes(todosOsGenes);
        } catch (error) {
            tbody.innerHTML = `<tr><td colspan="6" style="text-align: center; color: #e74c3c;">Erro ao carregar genes: ${error.message}</td></tr>`;
        }
    }

    function renderizarTabelaGenes(listaDeGenes) {
        const container = document.getElementById('container-tabelas-agrupadas');
        container.innerHTML = ""; 

        if (listaDeGenes.length === 0) {
            container.innerHTML = `<div style="text-align: center; padding: 20px; color: #7f8c8d; background: white; border-radius: 6px; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">Nenhum gene encontrado com estes filtros.</div>`;
            return;
        }

        const grupos = {};
        
        listaDeGenes.forEach(gene => {
            const famId = gene.familias_multigenicas ? gene.familias_multigenicas.id : 0;
            const famNome = gene.familias_multigenicas ? gene.familias_multigenicas.nome : "Sem Família";
            
            if (!grupos[famId]) {
                grupos[famId] = { nome: famNome, genes: [] };
            }
            grupos[famId].genes.push(gene);
        });

        for (const famId in grupos) {
            const grupo = grupos[famId];
            
            // Lógica inteligente: O grupo 0 (Sem Família) não pode ser editado nem excluído
            let menuHtml = '';
            if (famId == 0) {
                menuHtml = `
                    <div class="dropdown-submenu">
                        <button style="display: flex; justify-content: space-between; align-items: center;">
                            Download (FASTA) <span style="font-size: 10px; color: #94a3b8;">◀</span>
                        </button>
                        <div class="submenu-content">
                            <a href="/api/download_fasta/${famId}/dna">Genes (DNA)</a>
                            <a href="/api/download_fasta/${famId}/mrna">mRNAs</a>
                            <a href="/api/download_fasta/${famId}/proteina">Proteínas</a>
                        </div>
                    </div>
                `;
            } else {
                menuHtml = `
                    <button onclick="editarFamiliaAcaoRápida(${famId}, '${grupo.nome}')">✏️ Editar Família</button>
                    <button onclick="excluirFamilia(${famId})" style="color: #e74c3c;">🗑️ Excluir Família</button>
                    <div style="height: 1px; background-color: #e2e8f0; margin: 4px 0;"></div>
                    <div class="dropdown-submenu">
                        <button style="display: flex; justify-content: space-between; align-items: center;">
                            Download (FASTA) <span style="font-size: 10px; color: #94a3b8;">◀</span>
                        </button>
                        <div class="submenu-content">
                            <a href="/api/download_fasta/${famId}/dna">Genes (DNA)</a>
                            <a href="/api/download_fasta/${famId}/mrna">mRNAs</a>
                            <a href="/api/download_fasta/${famId}/proteina">Proteínas</a>
                        </div>
                    </div>
                `;
            }
            
            const htmlGrupo = `
                <div class="familia-group" style="margin-bottom: 30px; background: white; border-radius: 6px; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
                    
                    <div style="background-color: #2c3e50; padding: 10px 20px; display: flex; justify-content: space-between; align-items: center;">
                        <h3 style="margin: 0; font-size: 16px; color: white;">
                            Família: ${grupo.nome} 
                            <span style="font-size: 13px; font-weight: normal; color: #94a3b8; margin-left: 10px;">(${grupo.genes.length} genes)</span>
                        </h3>
                        
                        <div class="kebab-menu">
                            <div class="kebab-icon">⋮</div>
                            <div class="dropdown-content">
                                ${menuHtml}
                            </div>
                        </div>
                    </div>

                    <div class="table-container" style="box-shadow: none; border-radius: 0;">
                        <table class="data-table">
                            <thead>
                                <tr>
                                    <th width="10%">ID</th>
                                    <th width="35%">Nome do Gene</th>
                                    <th width="30%">Organismo</th>
                                    <th width="15%">Criado em</th>
                                    <th width="10%" style="text-align: center;">Ações</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${grupo.genes.map(gene => {
                                    const nomeOrg = gene.organismos ? gene.organismos.nome : '<span style="color:#94a3b8">Não definido</span>';
                                    const dataCriacao = new Date(gene.criado_em).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
                                    
                                    return `
                                    <tr>
                                        <td style="font-weight: bold; color: #64748b;">#${gene.id}</td>
                                        <td style="font-weight: bold; color: #2c3e50;">${gene.nome}</td>
                                        <td>${nomeOrg}</td>
                                        <td>${dataCriacao}</td>
                                        <td style="text-align: center;">
                                            <button class="action-btn" title="Editar Gene" onclick="editarGene(${gene.id})">✏️</button>
                                            <button class="action-btn" title="Excluir Gene" onclick="excluirGene(${gene.id})">🗑️</button>
                                        </td>
                                    </tr>`;
                                }).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>
            `;
            container.innerHTML += htmlGrupo;
        }
    }

    // Função para editar o nome da família direto do Dashboard
    window.editarFamiliaAcaoRápida = async function(id, nomeAtual) {
        const novoNome = prompt("Renomear família:", nomeAtual);
        
        if (!novoNome || novoNome.trim() === "" || novoNome === nomeAtual) {
            return; // Cancela se o usuário deixar em branco ou não mudar nada
        }

        try {
            const response = await fetch(`/api/familias/${id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ nome: novoNome.trim(), descricao: "" }) 
            });
            
            if (response.ok) {
                // Recarrega a tela silenciosamente para mostrar o novo nome
                carregarGenes(); 
                carregarFiltrosEGerenciadores(); 
            } else {
                alert("Erro ao tentar renomear a família no servidor.");
            }
        } catch (error) {
            alert("Erro de conexão.");
        }
    };

    // =========================================================
    // FILTROS DA TABELA (COM BUSCA EM TEMPO REAL)
    // =========================================================
    const selectFiltroOrg = document.getElementById('filtro-organismo');
    const inputFiltroFam = document.getElementById('filtro-familia-texto');
    const btnLimparFiltros = document.getElementById('btn-limpar-filtros');

    function aplicarFiltros() {
        const orgId = selectFiltroOrg.value;
        const termoBuscaFam = inputFiltroFam.value.toLowerCase().trim();

        const genesFiltrados = todosOsGenes.filter(gene => {
            // 1. Verifica organismo (Filtro Exato por ID)
            const matchOrg = orgId === "" || (gene.organismos && gene.organismos.id.toString() === orgId);
            
            // 2. Verifica família (Busca parcial por texto ignorando maiúsculas/minúsculas)
            let nomeFam = "sem família"; // Valor padrão caso o gene não tenha família
            
            if (gene.familias_multigenicas && gene.familias_multigenicas.nome) {
                nomeFam = gene.familias_multigenicas.nome.toLowerCase();
            }
            
            // Retorna verdadeiro se o input estiver vazio OU se o nome da família contiver o que foi digitado
            const matchFam = termoBuscaFam === "" || nomeFam.includes(termoBuscaFam);
            
            return matchOrg && matchFam;
        });

        renderizarTabelaGenes(genesFiltrados);
    }

    // Usamos 'change' para o select (dispara ao clicar na opção)
    selectFiltroOrg.addEventListener('change', aplicarFiltros);
    
    // Usamos 'input' para a caixa de texto (dispara a cada letra digitada ou apagada)
    inputFiltroFam.addEventListener('input', aplicarFiltros);
    
    btnLimparFiltros.addEventListener('click', () => {
        selectFiltroOrg.value = "";
        inputFiltroFam.value = "";
        aplicarFiltros();
    });

    // =========================================================
    // AÇÕES DE GENES (EDITAR E EXCLUIR)
    // =========================================================
    window.editarGene = function(id) {
        // Redireciona para o editor passando o ID na URL
        window.location.href = `/editor?id=${id}`;
    };

    window.excluirGene = async function(id) {
        if (!confirm(`TEM CERTEZA que deseja excluir o Gene #${id}? Todas as anotações visuais vinculadas a ele serão apagadas permanentemente.`)) return;

        try {
            const response = await fetch(`/api/genes/${id}`, { method: 'DELETE' });
            if (!response.ok) throw new Error("Erro ao excluir do banco.");
            
            alert("✅ Gene excluído com sucesso!");
            carregarGenes(); // Atualiza a tabela
        } catch (error) {
            alert(`❌ Falha ao excluir: ${error.message}`);
        }
    };

    // =========================================================
    // GERENCIAMENTO DE ORGANISMOS E FAMÍLIAS (CARREGAR E PREENCHER)
    // =========================================================
    async function carregarFiltrosEGerenciadores() {
        // --- ORGANISMOS ---
        try {
            const resOrg = await fetch('/api/organismos');
            const organismos = await resOrg.json();
            
            const listaModOrg = document.getElementById('lista-organismos');
            listaModOrg.innerHTML = "";
            
            // Mantém a primeira option "Todos" limpa no dropdown do filtro
            selectFiltroOrg.innerHTML = '<option value="">Todos os Organismos</option>';

            organismos.forEach(org => {
                // Popula o Filtro do topo da tela
                selectFiltroOrg.innerHTML += `<option value="${org.id}">${org.nome}</option>`;
                
                // Popula a lista de gerenciamento dentro do Modal
                listaModOrg.innerHTML += `
                    <li>
                        <div class="info"><span class="nome">${org.nome}</span></div>
                        <button class="action-btn" onclick="excluirOrganismo(${org.id})">🗑️</button>
                    </li>
                `;
            });
        } catch (e) { console.error("Erro organismos:", e); }

        // --- FAMÍLIAS ---
        try {
            const resFam = await fetch('/api/familias');
            const familias = await resFam.json();
            
            const listaModFam = document.getElementById('lista-familias');
            listaModFam.innerHTML = "";

            familias.forEach(fam => {
                listaModFam.innerHTML += `
                    <li>
                        <div class="info">
                            <span class="nome">${fam.nome}</span>
                            ${fam.descricao ? `<span class="desc">${fam.descricao}</span>` : ''}
                        </div>
                        <button class="action-btn" onclick="excluirFamilia(${fam.id})">🗑️</button>
                    </li>
                `;
            });
        } catch (e) { console.error("Erro famílias:", e); }
    }

    // =========================================================
    // ADICIONAR E EXCLUIR ORGANISMOS
    // =========================================================
    document.getElementById('btn-add-organismo').addEventListener('click', async () => {
        const inpNovoOrg = document.getElementById('inp-novo-organismo');
        const nome = inpNovoOrg.value.trim();
        if (!nome) return alert("Digite o nome do organismo.");

        try {
            const response = await fetch('/api/organismos', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ nome: nome })
            });
            if (response.ok) {
                inpNovoOrg.value = ""; // Limpa o campo
                carregarFiltrosEGerenciadores(); // Atualiza listas
            } else {
                alert("Erro ao salvar o organismo.");
            }
        } catch (e) { alert("Falha na rede."); }
    });

    window.excluirOrganismo = async function(id) {
        if (!confirm("Deseja excluir este organismo? Ele não pode ter genes vinculados a ele.")) return;
        try {
            const response = await fetch(`/api/organismos/${id}`, { method: 'DELETE' });
            if (response.ok) carregarFiltrosEGerenciadores();
            else alert("Não é possível excluir um organismo que possui genes cadastrados.");
        } catch (e) { alert("Erro de rede."); }
    };

    // =========================================================
    // ADICIONAR E EXCLUIR FAMÍLIAS
    // =========================================================
    document.getElementById('btn-add-familia').addEventListener('click', async () => {
        const inpNovaFam = document.getElementById('inp-nova-familia');
        const inpDescFam = document.getElementById('inp-desc-familia');
        
        const nome = inpNovaFam.value.trim();
        const desc = inpDescFam.value.trim();
        
        if (!nome) return alert("O nome da família é obrigatório.");

        try {
            const response = await fetch('/api/familias', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ nome: nome, descricao: desc })
            });
            if (response.ok) {
                inpNovaFam.value = ""; 
                inpDescFam.value = "";
                carregarFiltrosEGerenciadores();
            } else {
                alert("Erro ao salvar a família.");
            }
        } catch (e) { alert("Falha na rede."); }
    });

    window.excluirFamilia = async function(id) {
        if (!confirm("Deseja excluir esta família? Ela não pode ter genes vinculados a ela.")) return;
        try {
            const response = await fetch(`/api/familias/${id}`, { method: 'DELETE' });
            if (response.ok) carregarFiltrosEGerenciadores();
            else alert("Não é possível excluir uma família que possui genes cadastrados.");
        } catch (e) { alert("Erro de rede."); }
    };

});