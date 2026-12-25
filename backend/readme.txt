#Crie o usuário editor — sem is_staff, para ele não entrar no Django admin:

python manage.py shell -c "from django.contrib.auth import get_user_model as g; U=g(); u=U.objects.create_user('editor','editor@gmoney.local','senha-forte-123'); print(u.username, u.is_staff)"


#Depois associe ao grupo:
python manage.py create_editor_group --user editor


#Prove que a escrita funciona e que o público continua protegido

$body = @{ username = "editor"; password = "senha-forte-123" } | ConvertTo-Json
$key = (Invoke-RestMethod -Method Post -Uri http://localhost:8000/api/auth/login/ -ContentType "application/json" -Body $body).key

$produto = @{ name = "Geladeira Teste"; brand = "Marca X"; summary = "Resumo"; category = "geladeira"; is_active = $true } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri http://localhost:8000/api/products/ -Headers @{ Authorization = "Token $key" } -ContentType "application/json" -Body $produto