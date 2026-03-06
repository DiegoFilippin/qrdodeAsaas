import { getSupabase, asaasRequest, headers } from './shared.mjs';

export async function handler(event) {
    if (event.httpMethod === 'OPTIONS') {
        return { statusCode: 204, headers };
    }

    const supabase = getSupabase();

    // GET - List vendedores
    if (event.httpMethod === 'GET') {
        try {
            const { data, error } = await supabase
                .from('vendedores')
                .select('*')
                .eq('ativo', true)
                .order('nome');

            if (error) throw error;
            return { statusCode: 200, headers, body: JSON.stringify(data || []) };
        } catch (err) {
            return { statusCode: 500, headers, body: JSON.stringify({ error: 'Erro ao buscar vendedores.' }) };
        }
    }

    // POST - Create vendedor
    if (event.httpMethod === 'POST') {
        try {
            const { nome, cpf_cnpj } = JSON.parse(event.body);

            if (!nome || !cpf_cnpj) {
                return { statusCode: 400, headers, body: JSON.stringify({ error: 'Nome e CPF são obrigatórios.' }) };
            }

            // Create or find customer in Asaas
            let asaasCustomerId = null;
            const searchResult = await asaasRequest('GET', `/customers?cpfCnpj=${cpf_cnpj}`);

            if (searchResult.data && searchResult.data.length > 0) {
                asaasCustomerId = searchResult.data[0].id;
            } else {
                const customer = await asaasRequest('POST', '/customers', {
                    name: nome,
                    cpfCnpj: cpf_cnpj,
                    notificationDisabled: true,
                });
                asaasCustomerId = customer.id;
            }

            const { data: vendedor, error: dbError } = await supabase
                .from('vendedores')
                .insert({ nome, cpf_cnpj, asaas_customer_id: asaasCustomerId })
                .select()
                .single();

            if (dbError) {
                if (dbError.code === '23505') {
                    return { statusCode: 400, headers, body: JSON.stringify({ error: 'Já existe um vendedor com este CPF.' }) };
                }
                throw dbError;
            }

            return { statusCode: 200, headers, body: JSON.stringify(vendedor) };
        } catch (err) {
            return { statusCode: 500, headers, body: JSON.stringify({ error: err.message || 'Erro ao criar vendedor.' }) };
        }
    }

    return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
}
