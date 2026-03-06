import { createClient } from '@supabase/supabase-js';

const ASAAS_BASE_URL = 'https://api.asaas.com/v3';

export function getAsaasKey() {
    const key = process.env.ASAAS_API_KEY;
    if (!key) throw new Error('ASAAS_API_KEY not configured');
    return key;
}

export function getSupabase() {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_ANON_KEY;
    if (!url || !key) throw new Error('Supabase not configured');
    return createClient(url, key);
}

export async function asaasRequest(method, endpoint, body = null) {
    const options = {
        method,
        headers: {
            'Content-Type': 'application/json',
            'access_token': getAsaasKey(),
        },
    };

    if (body) options.body = JSON.stringify(body);

    const response = await fetch(`${ASAAS_BASE_URL}${endpoint}`, options);
    const data = await response.json();

    if (!response.ok) {
        const errorMsg = data.errors?.[0]?.description || data.message || 'Erro na API Asaas';
        const error = new Error(errorMsg);
        error.status = response.status;
        throw error;
    }

    return data;
}

export const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Content-Type': 'application/json',
};
