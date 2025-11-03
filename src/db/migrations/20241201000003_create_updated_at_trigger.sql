-- MySQL não precisa de trigger separado, já está com ON UPDATE CURRENT_TIMESTAMP
-- Este arquivo é mantido apenas para compatibilidade com versões anteriores
-- O comportamento já está implementado diretamente nas tabelas

-- No MySQL 8.0+, já temos DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
-- nas colunas updated_at, então não precisa de trigger adicional

SELECT 'Updated_at triggers are handled automatically in MySQL 8.0+' AS info;
