# 用 DNS 校验高校邮箱域名候选表
# 思路：学校官网域名基本就是邮箱域名的主域（学生邮箱挂在子域）。
# 用 DNS 解析验证候选域名是否真实存在 —— 解析不出来的说明我记错了，直接剔除。
$raw = @'
清华大学|tsinghua.edu.cn
北京大学|pku.edu.cn
中国人民大学|ruc.edu.cn
北京航空航天大学|buaa.edu.cn
北京理工大学|bit.edu.cn
北京师范大学|bnu.edu.cn
中国农业大学|cau.edu.cn
中央民族大学|muc.edu.cn
北京交通大学|bjtu.edu.cn
北京工业大学|bjut.edu.cn
北京科技大学|ustb.edu.cn
北京化工大学|buct.edu.cn
北京邮电大学|bupt.edu.cn
北京林业大学|bjfu.edu.cn
北京中医药大学|bucm.edu.cn
北京外国语大学|bfsu.edu.cn
中国传媒大学|cuc.edu.cn
中央财经大学|cufe.edu.cn
对外经济贸易大学|uibe.edu.cn
北京体育大学|bsu.edu.cn
中央音乐学院|ccom.edu.cn
中央美术学院|cafa.edu.cn
中央戏剧学院|chntheatre.edu.cn
中国政法大学|cupl.edu.cn
华北电力大学|ncepu.edu.cn
中国矿业大学（北京）|cumtb.edu.cn
中国石油大学（北京）|cup.edu.cn
中国地质大学（北京）|cugb.edu.cn
首都师范大学|cnu.edu.cn
首都医科大学|ccmu.edu.cn
北京语言大学|blcu.edu.cn
外交学院|cfau.edu.cn
中国人民公安大学|ppsuc.edu.cn
北京电影学院|bfa.edu.cn
北京舞蹈学院|bda.edu.cn
中国音乐学院|ccmusic.edu.cn
北京第二外国语学院|bisu.edu.cn
首都经济贸易大学|cueb.edu.cn
北京工商大学|btbu.edu.cn
北方工业大学|ncut.edu.cn
北京信息科技大学|bistu.edu.cn
北京建筑大学|bucea.edu.cn
北京联合大学|buu.edu.cn
复旦大学|fudan.edu.cn
上海交通大学|sjtu.edu.cn
同济大学|tongji.edu.cn
华东师范大学|ecnu.edu.cn
华东理工大学|ecust.edu.cn
东华大学|dhu.edu.cn
上海外国语大学|shisu.edu.cn
上海财经大学|sufe.edu.cn
上海大学|shu.edu.cn
上海理工大学|usst.edu.cn
上海师范大学|shnu.edu.cn
华东政法大学|ecupl.edu.cn
上海海事大学|shmtu.edu.cn
上海中医药大学|shutcm.edu.cn
上海音乐学院|shcmusic.edu.cn
上海戏剧学院|sta.edu.cn
上海体育学院|sus.edu.cn
上海对外经贸大学|suibe.edu.cn
上海电力大学|shiep.edu.cn
上海工程技术大学|sues.edu.cn
南开大学|nankai.edu.cn
天津大学|tju.edu.cn
天津医科大学|tmu.edu.cn
天津工业大学|tiangong.edu.cn
天津师范大学|tjnu.edu.cn
天津财经大学|tjufe.edu.cn
天津科技大学|tust.edu.cn
天津理工大学|tjut.edu.cn
中国民航大学|cauc.edu.cn
重庆大学|cqu.edu.cn
西南大学|swu.edu.cn
西南政法大学|swupl.edu.cn
重庆邮电大学|cqupt.edu.cn
重庆交通大学|cqjtu.edu.cn
重庆师范大学|cqnu.edu.cn
四川外国语大学|sisu.edu.cn
四川美术学院|scfai.edu.cn
中山大学|sysu.edu.cn
华南理工大学|scut.edu.cn
暨南大学|jnu.edu.cn
华南师范大学|scnu.edu.cn
华南农业大学|scau.edu.cn
广州中医药大学|gzucm.edu.cn
广东工业大学|gdut.edu.cn
广东外语外贸大学|gdufs.edu.cn
广州大学|gzhu.edu.cn
南方医科大学|smu.edu.cn
广州美术学院|gzarts.edu.cn
星海音乐学院|xhcom.edu.cn
深圳大学|szu.edu.cn
南方科技大学|sustech.edu.cn
汕头大学|stu.edu.cn
广东海洋大学|gdou.edu.cn
南京大学|nju.edu.cn
东南大学|seu.edu.cn
南京航空航天大学|nuaa.edu.cn
南京理工大学|njust.edu.cn
河海大学|hhu.edu.cn
南京农业大学|njau.edu.cn
中国药科大学|cpu.edu.cn
南京师范大学|njnu.edu.cn
南京邮电大学|njupt.edu.cn
南京林业大学|njfu.edu.cn
南京信息工程大学|nuist.edu.cn
南京中医药大学|njucm.edu.cn
南京审计大学|nau.edu.cn
南京财经大学|nufe.edu.cn
南京工业大学|njtech.edu.cn
江苏大学|ujs.edu.cn
苏州大学|suda.edu.cn
江南大学|jiangnan.edu.cn
中国矿业大学|cumt.edu.cn
扬州大学|yzu.edu.cn
浙江大学|zju.edu.cn
中国美术学院|caa.edu.cn
浙江工业大学|zjut.edu.cn
浙江师范大学|zjnu.edu.cn
杭州电子科技大学|hdu.edu.cn
浙江理工大学|zstu.edu.cn
浙江工商大学|zjgsu.edu.cn
中国计量大学|cjlu.edu.cn
宁波大学|nbu.edu.cn
温州医科大学|wmu.edu.cn
武汉大学|whu.edu.cn
华中科技大学|hust.edu.cn
中国地质大学（武汉）|cug.edu.cn
武汉理工大学|whut.edu.cn
华中师范大学|ccnu.edu.cn
华中农业大学|hzau.edu.cn
中南财经政法大学|zuel.edu.cn
湖北大学|hubu.edu.cn
武汉科技大学|wust.edu.cn
中南民族大学|scuec.edu.cn
国防科技大学|nudt.edu.cn
中南大学|csu.edu.cn
湖南大学|hnu.edu.cn
湖南师范大学|hunnu.edu.cn
湘潭大学|xtu.edu.cn
长沙理工大学|csust.edu.cn
四川大学|scu.edu.cn
电子科技大学|uestc.edu.cn
西南交通大学|swjtu.edu.cn
西南财经大学|swufe.edu.cn
四川农业大学|sicau.edu.cn
成都理工大学|cdut.edu.cn
西南石油大学|swpu.edu.cn
四川师范大学|sicnu.edu.cn
成都中医药大学|cdutcm.edu.cn
西安交通大学|xjtu.edu.cn
西北工业大学|nwpu.edu.cn
西安电子科技大学|xidian.edu.cn
长安大学|chd.edu.cn
陕西师范大学|snnu.edu.cn
西北大学|nwu.edu.cn
西北农林科技大学|nwafu.edu.cn
西安建筑科技大学|xauat.edu.cn
西安理工大学|xaut.edu.cn
西安外国语大学|xisu.edu.cn
西安美术学院|xafa.edu.cn
山东大学|sdu.edu.cn
中国海洋大学|ouc.edu.cn
中国石油大学（华东）|upc.edu.cn
山东师范大学|sdnu.edu.cn
青岛大学|qdu.edu.cn
山东科技大学|sdust.edu.cn
济南大学|ujn.edu.cn
郑州大学|zzu.edu.cn
河南大学|henu.edu.cn
河南师范大学|htu.edu.cn
河南理工大学|hpu.edu.cn
河北工业大学|hebut.edu.cn
燕山大学|ysu.edu.cn
河北大学|hbu.edu.cn
河北师范大学|hebtu.edu.cn
哈尔滨工业大学|hit.edu.cn
哈尔滨工程大学|hrbeu.edu.cn
东北林业大学|nefu.edu.cn
东北农业大学|neau.edu.cn
黑龙江大学|hlju.edu.cn
哈尔滨理工大学|hrbust.edu.cn
吉林大学|jlu.edu.cn
东北师范大学|nenu.edu.cn
延边大学|ybu.edu.cn
长春理工大学|cust.edu.cn
东北电力大学|neepu.edu.cn
大连理工大学|dlut.edu.cn
东北大学|neu.edu.cn
辽宁大学|lnu.edu.cn
大连海事大学|dlmu.edu.cn
东北财经大学|dufe.edu.cn
中国医科大学|cmu.edu.cn
沈阳工业大学|sut.edu.cn
鲁迅美术学院|lafa.edu.cn
中国科学技术大学|ustc.edu.cn
合肥工业大学|hfut.edu.cn
安徽大学|ahu.edu.cn
安徽师范大学|ahnu.edu.cn
安徽医科大学|ahmu.edu.cn
厦门大学|xmu.edu.cn
福州大学|fzu.edu.cn
福建师范大学|fjnu.edu.cn
华侨大学|hqu.edu.cn
福建农林大学|fafu.edu.cn
南昌大学|ncu.edu.cn
江西财经大学|jxufe.edu.cn
江西师范大学|jxnu.edu.cn
华东交通大学|ecjtu.edu.cn
云南大学|ynu.edu.cn
昆明理工大学|kmust.edu.cn
云南师范大学|ynnu.edu.cn
贵州大学|gzu.edu.cn
贵州师范大学|gznu.edu.cn
广西大学|gxu.edu.cn
广西师范大学|gxnu.edu.cn
桂林电子科技大学|guet.edu.cn
海南大学|hainanu.edu.cn
海南师范大学|hainnu.edu.cn
兰州大学|lzu.edu.cn
西北师范大学|nwnu.edu.cn
兰州交通大学|lzjtu.edu.cn
宁夏大学|nxu.edu.cn
青海大学|qhu.edu.cn
新疆大学|xju.edu.cn
石河子大学|shzu.edu.cn
西藏大学|utibet.edu.cn
内蒙古大学|imu.edu.cn
山西大学|sxu.edu.cn
太原理工大学|tyut.edu.cn
中北大学|nuc.edu.cn
'@

$rows = $raw -split "`n" | Where-Object { $_.Trim() -ne '' }
Write-Output ('候选学校数: ' + $rows.Count)
Write-Output ''

$ok = @()
$bad = @()
foreach ($r in $rows) {
  $p = $r.Trim() -split '\|', 2
  $name = $p[0]; $dom = $p[1]
  if (-not $name -or -not $dom) { continue }
  try {
    $res = Resolve-DnsName -Name $dom -Type A -ErrorAction Stop -DnsOnly
    if ($res) { $ok += $r.Trim() } else { $bad += ($name + '  (' + $dom + ')') }
  } catch {
    # A 记录查不到时再试 CNAME / 任意记录
    try {
      $res2 = Resolve-DnsName -Name $dom -ErrorAction Stop
      if ($res2) { $ok += $r.Trim() } else { $bad += ($name + '  (' + $dom + ')') }
    } catch { $bad += ($name + '  (' + $dom + ')') }
  }
}

Write-Output ('解析成功: ' + $ok.Count + ' 所')
Write-Output ''
Write-Output '===== 解析失败（我记错的域名，需要剔除或修正）====='
if ($bad.Count -eq 0) { Write-Output '  （无）' } else { $bad | ForEach-Object { Write-Output ('  x ' + $_) } }

# 把成功的存成文件，下一步直接用来生成配置
$okFile = Join-Path $PSScriptRoot 'edu-domains-ok.txt'
[System.IO.File]::WriteAllLines($okFile, $ok, [System.Text.UTF8Encoding]::new($true))
Write-Output ''
Write-Output ('成功清单已写入: ' + $okFile)
