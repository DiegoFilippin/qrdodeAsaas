import { getSupabase, asaasRequest, headers } from './shared.mjs';

export async function handler(event) {
    if (event.httpMethod === 'OPTIONS') {
        return { statusCode: 204, headers };
    }

    if (event.httpMethod !== 'POST') {
        return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
    }

    try {
        const { nome_cliente, vendedor_id, quantidade, valor } = JSON.parse(event.body);

        if (!nome_cliente) return { statusCode: 400, headers, body: JSON.stringify({ error: 'Nome do cliente é obrigatório.' }) };
        if (!vendedor_id) return { statusCode: 400, headers, body: JSON.stringify({ error: 'Selecione um vendedor.' }) };
        if (!quantidade || quantidade < 1) return { statusCode: 400, headers, body: JSON.stringify({ error: 'Quantidade inválida.' }) };

        const supabase = getSupabase();

        // Get vendedor
        const { data: vendedor, error: vendedorErr } = await supabase
            .from('vendedores')
            .select('*')
            .eq('id', vendedor_id)
            .single();

        if (vendedorErr || !vendedor) {
            return { statusCode: 400, headers, body: JSON.stringify({ error: 'Vendedor não encontrado.' }) };
        }

        if (!vendedor.asaas_customer_id) {
            return { statusCode: 400, headers, body: JSON.stringify({ error: 'Vendedor não possui customer no Asaas.' }) };
        }

        const copoLabel = quantidade === 1 ? 'Copo' : 'Copos';
        const descricao = `${quantidade} ${copoLabel} - ${nome_cliente}`;

        const today = new Date();
        const dueDate = today.toISOString().split('T')[0];

        // Create PIX payment
        const payment = await asaasRequest('POST', '/payments', {
            customer: vendedor.asaas_customer_id,
            billingType: 'PIX',
            value: valor,
            dueDate,
            description: descricao,
            externalReference: 'copos',
        });

        // Get QR Code
        const qrCode = await asaasRequest('GET', `/payments/${payment.id}/pixQrCode`);

        // Save to Supabase
        const { data: venda } = await supabase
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

        return {
            statusCode: 200,
            headers,
            body: JSON.stringify({
                paymentId: payment.id,
                status: payment.status,
                value: payment.value,
                dueDate: payment.dueDate,
                qrCodeImage: qrCode.encodedImage,
                pixCode: qrCode.payload,
                invoiceUrl: payment.invoiceUrl,
                vendaId: venda?.id,
            }),
        };
    } catch (err) {
        return {
            statusCode: err.status || 500,
            headers,
            body: JSON.stringify({ error: err.message || 'Erro interno.' }),
        };
    }
}
