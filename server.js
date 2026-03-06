import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3333;

// ===== Asaas Config =====
const ASAAS_BASE_URL = 'https://api.asaas.com/v3';
const ASAAS_API_KEY = process.env.ASAAS_API_KEY;

if (!ASAAS_API_KEY) {
    console.error('❌ ASAAS_API_KEY não configurada!');
    process.exit(1);
}

// ===== Supabase Config =====
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    console.error('❌ SUPABASE_URL ou SUPABASE_ANON_KEY não configuradas!');
    process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

app.use(cors());
app.use(express.json());
app.use(express.static('.'));

// ===== Helper: chamada à API do Asaas =====
async function asaasRequest(method, endpoint, body = null) {
    const options = {
        method,
        headers: {
            'Content-Type': 'application/json',
            'access_token': ASAAS_API_KEY,
        },
    };

    if (body) {
        options.body = JSON.stringify(body);
    }

    const response = await fetch(`${ASAAS_BASE_URL}${endpoint}`, options);
    const data = await response.json();

    if (!response.ok) {
        const errorMsg = data.errors?.[0]?.description || data.message || 'Erro na API Asaas';
        const error = new Error(errorMsg);
        error.status = response.status;
        error.asaasErrors = data.errors;
        throw error;
    }

    return data;
}

// ========================================
// VENDEDORES
// ========================================

// Listar vendedores
app.get('/vendedores', async (req, res) => {
    try {
        const { data, error } = await supabase
            .from('vendedores')
            .select('*')
            .eq('ativo', true)
            .order('nome');

        if (error) throw error;
        res.json(data || []);
    } catch (err) {
        res.status(500).json({ error: 'Erro ao buscar vendedores.' });
    }
});

// Criar vendedor
app.post('/vendedores', async (req, res) => {
    try {
        const { nome, cpf_cnpj } = req.body;

        if (!nome || !cpf_cnpj) {
            return res.status(400).json({ error: 'Nome e CPF são obrigatórios.' });
        }

        console.log(`\n👤 Criando vendedor: ${nome} (CPF: ${cpf_cnpj})`);

        // Criar ou buscar customer no Asaas
        let asaasCustomerId = null;
        try {
            const searchResult = await asaasRequest('GET', `/customers?cpfCnpj=${cpf_cnpj}`);

            if (searchResult.data && searchResult.data.length > 0) {
                asaasCustomerId = searchResult.data[0].id;
                console.log(`  ✅ Customer Asaas encontrado: ${asaasCustomerId}`);
            } else {
                const customer = await asaasRequest('POST', '/customers', {
                    name: nome,
                    cpfCnpj: cpf_cnpj,
                    notificationDisabled: true,
                });
                asaasCustomerId = customer.id;
                console.log(`  ✅ Customer Asaas criado: ${asaasCustomerId}`);
            }
        } catch (asaasErr) {
            console.error('  ⚠️ Erro no Asaas:', asaasErr.message);
            return res.status(400).json({ error: `Erro ao registrar no Asaas: ${asaasErr.message}` });
        }

        // Salvar no Supabase
        const { data: vendedor, error: dbError } = await supabase
            .from('vendedores')
            .insert({
                nome,
                cpf_cnpj,
                asaas_customer_id: asaasCustomerId,
            })
            .select()
            .single();

        if (dbError) {
            if (dbError.code === '23505') {
                return res.status(400).json({ error: 'Já existe um vendedor com este CPF.' });
            }
            throw dbError;
        }

        console.log(`  ✅ Vendedor salvo: ${vendedor.id}`);
        res.json(vendedor);
    } catch (err) {
        console.error('  ❌ Erro:', err.message);
        res.status(500).json({ error: 'Erro ao criar vendedor.' });
    }
});

// ========================================
// GERAR PIX
// ========================================

app.post('/gerar-pix', async (req, res) => {
    try {
        const { nome_cliente, vendedor_id, quantidade, valor } = req.body;

        if (!nome_cliente) {
            return res.status(400).json({ error: 'Nome do cliente é obrigatório.' });
        }

        if (!vendedor_id) {
            return res.status(400).json({ error: 'Selecione um vendedor.' });
        }

        if (!quantidade || quantidade < 1) {
            return res.status(400).json({ error: 'Quantidade inválida.' });
        }

        // Buscar vendedor no banco
        const { data: vendedor, error: vendedorErr } = await supabase
            .from('vendedores')
            .select('*')
            .eq('id', vendedor_id)
            .single();

        if (vendedorErr || !vendedor) {
            return res.status(400).json({ error: 'Vendedor não encontrado.' });
        }

        if (!vendedor.asaas_customer_id) {
            return res.status(400).json({ error: 'Vendedor não possui customer no Asaas.' });
        }

        const copoLabel = quantidade === 1 ? 'Copo' : 'Copos';
        const descricao = `${quantidade} ${copoLabel} - ${nome_cliente}`;

        console.log(`\n📋 Nova cobrança PIX: ${descricao} - R$${valor.toFixed(2)} - Vendedor: ${vendedor.nome}`);

        // 1. Criar cobrança PIX usando o customer do vendedor
        console.log('  💳 Criando cobrança PIX...');

        const today = new Date();
        const dueDate = today.toISOString().split('T')[0];

        const payment = await asaasRequest('POST', '/payments', {
            customer: vendedor.asaas_customer_id,
            billingType: 'PIX',
            value: valor,
            dueDate: dueDate,
            description: descricao,
            externalReference: 'copos',
        });
        console.log(`  ✅ Cobrança criada: ${payment.id}`);

        // 2. Buscar QR Code PIX
        console.log('  📱 Gerando QR Code...');
        const qrCode = await asaasRequest('GET', `/payments/${payment.id}/pixQrCode`);
        console.log('  ✅ QR Code gerado com sucesso!');

        // 3. Salvar no Supabase
        console.log('  💾 Salvando venda no banco...');
        const { data: venda, error: dbError } = await supabase
            .from('vendas_copos')
            .insert({
                nome_cliente,
                cpf_cliente: vendedor.cpf_cnpj,
                vendedor: vendedor.nome,
                quantidade,
                valor,
                descricao,
                payment_id: payment.id,
                customer_id: vendedor.asaas_customer_id,
                status: payment.status,
                pix_code: qrCode.payload,
                invoice_url: payment.invoiceUrl,
                external_reference: 'copos',
            })
            .select()
            .single();

        if (dbError) {
            console.error('  ⚠️ Erro ao salvar no banco:', dbError.message);
        } else {
            console.log(`  ✅ Venda salva: ${venda.id}`);
        }

        // 4. Responder
        res.json({
            paymentId: payment.id,
            status: payment.status,
            value: payment.value,
            dueDate: payment.dueDate,
            qrCodeImage: qrCode.encodedImage,
            pixCode: qrCode.payload,
            invoiceUrl: payment.invoiceUrl,
            vendaId: venda?.id,
        });

        console.log('  🎉 Cobrança enviada!\n');

    } catch (err) {
        console.error('  ❌ Erro:', err.message);
        res.status(err.status || 500).json({
            error: err.message || 'Erro interno ao gerar cobrança PIX.',
        });
    }
});

// ========================================
// VENDAS
// ========================================

app.get('/vendas', async (req, res) => {
    try {
        const { vendedor } = req.query;

        let query = supabase
            .from('vendas_copos')
            .select('*')
            .order('created_at', { ascending: false });

        if (vendedor && vendedor !== 'todos') {
            query = query.eq('vendedor', vendedor);
        }

        const { data, error } = await query;

        if (error) throw error;
        res.json(data || []);
    } catch (err) {
        console.error('Erro ao listar vendas:', err.message);
        res.status(500).json({ error: 'Erro ao buscar vendas.' });
    }
});

// ========================================
// WEBHOOK ASAAS
// ========================================

app.post('/webhook/asaas', async (req, res) => {
    try {
        const { event, payment } = req.body;

        console.log(`\n🔔 Webhook Asaas: ${event}`);

        if (!payment || !payment.id) {
            return res.status(200).json({ received: true });
        }

        if (payment.externalReference !== 'copos') {
            console.log('  ⏭️ Ignorando: externalReference diferente de "copos"');
            return res.status(200).json({ received: true });
        }

        let newStatus = null;
        switch (event) {
            case 'PAYMENT_CONFIRMED':
            case 'PAYMENT_RECEIVED':
                newStatus = 'RECEIVED';
                break;
            case 'PAYMENT_RECEIVED_IN_CASH_UNDONE':
                newStatus = 'PENDING';
                break;
            case 'PAYMENT_OVERDUE':
                newStatus = 'OVERDUE';
                break;
            case 'PAYMENT_DELETED':
                newStatus = 'DELETED';
                break;
            case 'PAYMENT_REFUNDED':
                newStatus = 'REFUNDED';
                break;
            case 'PAYMENT_CREATED':
                newStatus = 'PENDING';
                break;
            case 'PAYMENT_UPDATED':
                newStatus = payment.status;
                break;
            default:
                // Verificar se é um status reconhecido no body
                if (payment.status === 'RECEIVED_IN_CASH') {
                    newStatus = 'RECEIVED_IN_CASH';
                } else {
                    console.log(`  ⏭️ Evento não mapeado: ${event}`);
                    return res.status(200).json({ received: true });
                }
        }

        console.log(`  📋 Payment: ${payment.id} → Status: ${newStatus}`);

        const { error: dbError } = await supabase
            .from('vendas_copos')
            .update({ status: newStatus })
            .eq('payment_id', payment.id);

        if (dbError) {
            console.error('  ⚠️ Erro ao atualizar no banco:', dbError.message);
        } else {
            console.log('  ✅ Status atualizado no banco!');
        }

        res.status(200).json({ received: true });
    } catch (err) {
        console.error('  ❌ Erro no webhook:', err.message);
        res.status(200).json({ received: true });
    }
});

// ===== Start Server =====
app.listen(PORT, () => {
    console.log('');
    console.log('╔═══════════════════════════════════════════════╗');
    console.log('║   🟢 Servidor PIX Asaas rodando!             ║');
    console.log(`║   📍 http://localhost:${PORT}                   ║`);
    console.log('║   🔑 API Key: ****' + ASAAS_API_KEY.slice(-6) + '                      ║');
    console.log('║   📦 Supabase: conectado                     ║');
    console.log('║   🔔 Webhook: /webhook/asaas                 ║');
    console.log('╚═══════════════════════════════════════════════╝');
    console.log('');
});
