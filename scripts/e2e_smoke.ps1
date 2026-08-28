$ErrorActionPreference = "Stop"
$base = "http://127.0.0.1:8010/api"
$srv = Start-Process python -ArgumentList "manage.py","runserver","127.0.0.1:8010","--noreload" -WorkingDirectory "C:\project1" -PassThru -WindowStyle Hidden
Start-Sleep -Seconds 5
$failures = @()

function Check($name, $condition) {
    if ($condition) { Write-Output ("PASS  " + $name) }
    else { Write-Output ("FAIL  " + $name); $script:failures += $name }
}

# Returns HTTP status code without throwing on 4xx/5xx.
function Get-HttpStatus($method, $uri, $headers, $body) {
    try {
        $params = @{ Uri = $uri; Method = $method; UseBasicParsing = $true }
        if ($headers) { $params.Headers = $headers }
        if ($body) { $params.ContentType = "application/json"; $params.Body = $body }
        $resp = Invoke-WebRequest @params
        return [int]$resp.StatusCode
    } catch {
        if ($_.Exception.Response) { return [int]$_.Exception.Response.StatusCode }
        throw
    }
}

try {
    # ---------- Registration & Login ----------
    $ts = Get-Date -Format "HHmmss"
    $email1 = "e2e_a_$ts@test.com"
    $email2 = "e2e_b_$ts@test.com"

    $r1 = Invoke-RestMethod -Uri "$base/auth/register/" -Method Post -ContentType "application/json" -Body (@{ first_name="User"; email=$email1; password="Str0ngPass1"; password2="Str0ngPass1" } | ConvertTo-Json)
    Check "register user A" ($r1.message -eq "Account created successfully")

    $r1b = Invoke-RestMethod -Uri "$base/auth/register/" -Method Post -ContentType "application/json" -Body (@{ first_name="User"; email=$email2; password="Str0ngPass1"; password2="Str0ngPass1" } | ConvertTo-Json)
    Check "register user B" ($null -ne $r1b.user)

    Check "duplicate email rejected" ((Get-HttpStatus "POST" "$base/auth/register/" $null (@{ first_name="X"; email=$email1; password="Str0ngPass1"; password2="Str0ngPass1" } | ConvertTo-Json)) -eq 400)

    $login = Invoke-RestMethod -Uri "$base/auth/login/" -Method Post -ContentType "application/json" -Body (@{ username=$email1; password="Str0ngPass1" } | ConvertTo-Json)
    Check "login by email returns tokens" ($login.access.Length -gt 20 -and $login.refresh.Length -gt 20)

    Check "wrong password rejected" ((Get-HttpStatus "POST" "$base/auth/login/" $null (@{ username=$email1; password="WrongPass1" } | ConvertTo-Json)) -eq 401)

    $h1 = @{ Authorization = "Bearer " + $login.access }

    $me = Invoke-RestMethod -Uri "$base/auth/me/" -Headers $h1
    Check "auth/me works" ($me.email -eq $email1)

    Check "unauthenticated request blocked" ((Get-HttpStatus "GET" "$base/expenses/" $null $null) -eq 401)

    # ---------- Categories ----------
    $cats = Invoke-RestMethod -Uri "$base/expenses/categories/" -Headers $h1
    Check "default categories exist" ($cats.Count -ge 8)
    $food = $cats | Where-Object { $_.name -eq "Food" }

    # ---------- Expenses CRUD ----------
    $today = (Get-Date).ToString("yyyy-MM-dd")
    $exp = Invoke-RestMethod -Uri "$base/expenses/" -Method Post -Headers $h1 -ContentType "application/json" -Body (@{ description="Lunch"; amount=250.50; category=$food.id; payment_method="upi"; expense_date=$today } | ConvertTo-Json)
    Check "create expense" ($exp.description -eq "Lunch")

    $exp2 = Invoke-RestMethod -Uri "$base/expenses/" -Method Post -Headers $h1 -ContentType "application/json" -Body (@{ description="Movie"; amount=500; category=($cats | Where-Object { $_.name -eq "Entertainment" }).id; payment_method="debit_card"; expense_date=$today } | ConvertTo-Json)
    Check "create second expense" ([double]$exp2.amount -eq 500)

    Check "negative amount rejected" ((Get-HttpStatus "POST" "$base/expenses/" $h1 (@{ description="Bad"; amount=-5; category=$food.id; payment_method="cash"; expense_date=$today } | ConvertTo-Json)) -eq 400)

    $list = Invoke-RestMethod -Uri "$base/expenses/?page_size=10" -Headers $h1
    Check "paginated list has count" ($list.count -eq 2 -and $null -ne $list.results)

    $filtered = Invoke-RestMethod -Uri "$base/expenses/?search=lunch" -Headers $h1
    Check "search filter matches" ($filtered.count -eq 1)

    $upd = Invoke-RestMethod -Uri "$base/expenses/$($exp.id)/" -Method Patch -Headers $h1 -ContentType "application/json" -Body (@{ amount=300 } | ConvertTo-Json)
    Check "update expense" ([double]$upd.amount -eq 300)

    $summ = Invoke-RestMethod -Uri "$base/expenses/summary/" -Headers $h1
    Check "expense summary totals" ([double]$summ.total_expenses -eq 800)

    # ---------- User isolation ----------
    $loginB = Invoke-RestMethod -Uri "$base/auth/login/" -Method Post -ContentType "application/json" -Body (@{ username=$email2; password="Str0ngPass1" } | ConvertTo-Json)
    $hB = @{ Authorization = "Bearer " + $loginB.access }
    $listB = Invoke-RestMethod -Uri "$base/expenses/" -Headers $hB
    Check "user B sees no user A expenses" ($listB.count -eq 0)

    Check "user B cannot access A's expense" ((Get-HttpStatus "GET" "$base/expenses/$($exp.id)/" $hB $null) -eq 404)

    # ---------- Budgets ----------
    $mb = Invoke-RestMethod -Uri "$base/budgets/monthly/" -Method Post -Headers $h1 -ContentType "application/json" -Body (@{ category=$null; month=(Get-Date).Month; year=(Get-Date).Year; amount=1000 } | ConvertTo-Json)
    Check "monthly budget created" ($null -eq $mb.category_name -and [double]$mb.amount -eq 1000)

    $cb = Invoke-RestMethod -Uri "$base/budgets/categories/" -Method Post -Headers $h1 -ContentType "application/json" -Body (@{ category=$food.id; month=(Get-Date).Month; year=(Get-Date).Year; amount=400 } | ConvertTo-Json)
    Check "category budget created with usage" ($cb.status -eq "approaching_limit" -and [double]$cb.usage_percentage -eq 75.0)

    $bs = Invoke-RestMethod -Uri "$base/budgets/summary/?month=$((Get-Date).Month)&year=$((Get-Date).Year)" -Headers $h1
    Check "budget summary aggregates" ([double]$bs.monthly_budget -eq 1000 -and [double]$bs.total_spent -eq 800)

    $alerts = Invoke-RestMethod -Uri "$base/budgets/alerts/?month=$((Get-Date).Month)&year=$((Get-Date).Year)" -Headers $h1
    Check "budget alerts generated" ($alerts.alerts.Count -ge 1)

    $ins = Invoke-RestMethod -Uri "$base/budgets/insights/?month=$((Get-Date).Month)&year=$((Get-Date).Year)" -Headers $h1
    Check "budget insights returned" ($ins.insights.Count -ge 1)

    $cbUpd = Invoke-RestMethod -Uri "$base/budgets/categories/$($cb.id)/" -Method Patch -Headers $h1 -ContentType "application/json" -Body (@{ amount=2000 } | ConvertTo-Json)
    Check "category budget update recalculates" ($cbUpd.status -eq "on_track")

    Check "category budget deleted" ((Get-HttpStatus "DELETE" "$base/budgets/categories/$($cb.id)/" $h1 $null) -eq 204)

    # ---------- Reports ----------
    $q = "?year=$(Get-Date -Format yyyy)&month=$((Get-Date).Month)"
    $rep = Invoke-RestMethod -Uri "$base/reports/monthly/$q" -Headers $h1
    Check "reports/monthly" ([double]$rep.total_expenses -eq 800)

    $rcat = Invoke-RestMethod -Uri "$base/reports/categories/$q" -Headers $h1
    Check "reports/categories" ($rcat.categories.Count -eq 2)

    $rdaily = Invoke-RestMethod -Uri "$base/reports/daily/$q" -Headers $h1
    Check "reports/daily" ($rdaily.days.Count -eq 1)

    $rpm = Invoke-RestMethod -Uri "$base/reports/payment-methods/$q" -Headers $h1
    Check "reports/payment-methods" ($rpm.payment_methods.Count -eq 2)

    $rtrend = Invoke-RestMethod -Uri "$base/reports/trend/?months=6" -Headers $h1
    Check "reports/trend zero-fills months" ($rtrend.trend.Count -eq 6)

    $rsum = Invoke-RestMethod -Uri "$base/reports/summary/$q" -Headers $h1
    Check "reports/summary budget_usage" ($null -ne $rsum.budget_usage.usage_percentage)

    $rins = Invoke-RestMethod -Uri "$base/reports/insights/$q" -Headers $h1
    Check "reports/insights" ($rins.insights.Count -ge 1)

    $dash = Invoke-RestMethod -Uri "$base/reports/dashboard/" -Headers $h1
    Check "dashboard payload complete" ($dash.recent_transactions.Count -eq 2 -and $dash.categories.Count -eq 2)

    # ---------- AI Advisor ----------
    $adv = Invoke-RestMethod -Uri "$base/ai/advice/" -Method Post -Headers $h1 -ContentType "application/json" -Body (@{ year=(Get-Date).Year; month=(Get-Date).Month } | ConvertTo-Json)
    Check "ai/advice structured response" ($adv.advice.summary.Length -gt 0 -and $adv.advice.recommendations.Count -ge 1)

    $quick = Invoke-RestMethod -Uri "$base/ai/quick-advice/" -Headers $h1
    Check "ai/quick-advice rule-based" ($quick.advice.summary.Length -gt 0)

    # ---------- Profile & Preferences ----------
    $profUpd = Invoke-RestMethod -Uri "$base/profile/" -Method Patch -Headers $h1 -ContentType "application/json" -Body (@{ phone="+91 90000 00000"; occupation="Student"; monthly_income=20000; bio="E2E test user" } | ConvertTo-Json)
    Check "profile PATCH persists" ($profUpd.profile.occupation -eq "Student" -and [double]$profUpd.profile.monthly_income -eq 20000)

    $prefs = Invoke-RestMethod -Uri "$base/profile/preferences/" -Method Patch -Headers $h1 -ContentType "application/json" -Body (@{ currency="USD"; date_format="MM/DD/YYYY"; theme="dark"; budget_threshold=70; monthly_report=$false } | ConvertTo-Json)
    Check "preferences PATCH persists" ($prefs.preferences.currency -eq "USD" -and $prefs.preferences.budget_threshold -eq 70)

    Check "threshold validation enforced" ((Get-HttpStatus "PATCH" "$base/profile/preferences/" $h1 (@{ budget_threshold=150 } | ConvertTo-Json)) -eq 400)

    # ---------- Change Password & Re-login ----------
    Invoke-RestMethod -Uri "$base/auth/change-password/" -Method Post -Headers $h1 -ContentType "application/json" -Body (@{ old_password="Str0ngPass1"; new_password="N3wStrong9"; new_password2="N3wStrong9" } | ConvertTo-Json) | Out-Null
    $relogin = Invoke-RestMethod -Uri "$base/auth/login/" -Method Post -ContentType "application/json" -Body (@{ username=$email1; password="N3wStrong9" } | ConvertTo-Json)
    Check "password change + re-login" ($relogin.access.Length -gt 20)

    # ---------- Logout (token blacklist) ----------
    Check "logout blacklists token" ((Get-HttpStatus "POST" "$base/auth/logout/" $h1 (@{ refresh=$relogin.refresh } | ConvertTo-Json)) -eq 200)
    Check "blacklisted refresh unusable" ((Get-HttpStatus "POST" "$base/auth/token/refresh/" $null (@{ refresh=$relogin.refresh } | ConvertTo-Json)) -eq 401)

    Write-Output ""
    if ($failures.Count -eq 0) { Write-Output "ALL E2E CHECKS PASSED" }
    else { Write-Output ("FAILURES: " + ($failures -join "; ")) }
}
finally {
    Stop-Process -Id $srv.Id -Force -ErrorAction SilentlyContinue
    Get-NetTCPConnection -LocalPort 8010 -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
}
