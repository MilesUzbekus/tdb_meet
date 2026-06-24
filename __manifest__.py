# -*- coding: utf-8 -*-
{
    'name': 'TDB Meet — запись звонков и режим «зрителя»',
    'version': '18.0.1.0.0',
    'summary': 'Кнопки записи звука/видео в звонках Discuss и режим '
               '«гости — только зрители» для встреч по ссылке-приглашению',
    'description': """
TDB Meet
========
1. Кнопки «Записать звук» / «Записать видео» в панели звонка (меню «...»).
   Запись делается в браузере (MediaRecorder), по остановке файл .webm
   автоматически прикладывается сообщением в чат этого звонка.
   Доступно только внутренним пользователям.
2. Режим «Гости — только зрители»: переключатель в панели звонка
   (для внутренних пользователей). Когда включён, гости по
   ссылке-приглашению не могут включить микрофон, камеру или
   демонстрацию экрана — ни в интерфейсе, ни через API
   (серверное принуждение в _update_and_broadcast / _rtc_join_call).
""",
    'author': 'ТДБ',
    'website': 'https://crm.example.com',
    'license': 'LGPL-3',
    'category': 'Productivity/Discuss',
    'depends': ['mail'],
    'data': [],
    'assets': {
        'web.assets_backend': [
            'tdb_meet/static/src/viewer_mode.js',
            'tdb_meet/static/src/call_recorder.js',
        ],
        # guest-facing public call page (/chat/<id>/<token>) uses this bundle
        'mail.assets_public': [
            'tdb_meet/static/src/viewer_mode.js',
        ],
    },
    'installable': True,
    'application': False,
    'auto_install': False,
}
