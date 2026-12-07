/**
 * レース選択UI: 競馬場を選ぶ → レース番号を選ぶ → 出走表/結果を表示。
 *
 * 出走表のHTMLはサーバー側（PHPの描画関数）で組み立てたものを取得して差し込む。
 * 表の組み立てをJS側にも書くと、項目追加のたびに2箇所直すことになるため。
 */
(function () {
    'use strict';

    var endpoint = (window.keibaRaceSelector && window.keibaRaceSelector.endpoint) || '';

    // 鍵付きレースの「LINE登録して全レースを見る」ボタン。
    //
    // 認証URLは押された時点で取得する。URLに含まれる state は毎回変わるため、
    // ページ生成時に埋め込むと、キャッシュされたページから使い回されて認証が失敗する。
    document.addEventListener('click', function (event) {
        var btn = event.target.closest && event.target.closest('.keiba-line-cta');
        if (!btn) {
            return;
        }
        btn.disabled = true;
        var original = btn.textContent;
        btn.textContent = '読み込み中...';

        fetch('/wp-json/hrc/v1/line/login-url', { credentials: 'same-origin' })
            .then(function (res) { return res.json(); })
            .then(function (data) {
                if (data && data.url) {
                    window.location.href = data.url;
                    return;
                }
                throw new Error('no url');
            })
            .catch(function () {
                btn.disabled = false;
                btn.textContent = original;
                alert('LINE登録ページを開けませんでした。時間をおいて再度お試しください。');
            });
    });

    document.querySelectorAll('.keiba-selector').forEach(function (root) {
        var trackButtons = root.querySelectorAll('.keiba-track-btn');
        var stepRaces = root.querySelector('.keiba-step-races');
        var raceGrids = root.querySelectorAll('.keiba-race-grid');
        var stepDetail = root.querySelector('.keiba-step-detail');
        var detailBody = root.querySelector('.keiba-detail-body');
        var detailHeading = root.querySelector('.keiba-detail-heading');

        if (!stepRaces || !stepDetail || !detailBody) {
            return;
        }

        function selectTrack(code) {
            trackButtons.forEach(function (btn) {
                btn.classList.toggle('is-active', btn.dataset.track === code);
            });
            raceGrids.forEach(function (grid) {
                grid.hidden = grid.dataset.track !== code;
            });
            stepRaces.hidden = false;

            // 競馬場を切り替えたら、前の競馬場のレース表示は消す
            // （別競馬場の出走表が残っていると誤読につながるため）。
            stepDetail.hidden = true;
            detailBody.innerHTML = '';
            root.querySelectorAll('.keiba-race-btn').forEach(function (btn) {
                btn.classList.remove('is-active');
            });

            stepRaces.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }

        // 無料公開レースの予想を見た直後に、残りのレースはLINE登録で見られると案内する。
        // 無料レースを開いた人が最も登録に近いが、ページ上部の案内はその時点で画面外にあるため。
        // 鍵付きレースが無い（登録済みの）閲覧者や、鍵付きの案内が返ってきたときは出さない。
        function appendAfterFreeCta(html) {
            var lockedCount = root.querySelectorAll('.keiba-race-btn.is-locked').length;
            if (!lockedCount || html.indexOf('keiba-locked') !== -1) {
                return;
            }
            var box = document.createElement('div');
            box.className = 'keiba-free-promo keiba-after-cta';
            box.innerHTML =
                '<p class="keiba-free-promo-headline">残り' + lockedCount + 'レースの予想はLINE登録で見放題</p>' +
                '<p>LINEで友だち追加するだけ。登録料・月額料金は0円です。</p>' +
                '<button type="button" class="keiba-line-cta" data-cta="prediction_after_free">LINE無料登録して全レースを見る</button>';
            detailBody.appendChild(box);
        }

        function selectRace(button) {
            var raceKey = button.dataset.raceKey;
            if (!raceKey || !endpoint) {
                return;
            }

            root.querySelectorAll('.keiba-race-btn').forEach(function (btn) {
                btn.classList.toggle('is-active', btn === button);
            });

            stepDetail.hidden = false;
            detailBody.innerHTML = '<p class="keiba-loading">読み込み中...</p>';

            // view は表示の種類。'prediction' なら予想だけを返してもらう
            // （LINEリッチメニューから開く予想ページ用）。既定は出走表／結果。
            var view = root.dataset.view || 'race';
            var url = endpoint + (endpoint.indexOf('?') === -1 ? '?' : '&') +
                'race_key=' + encodeURIComponent(raceKey) +
                '&view=' + encodeURIComponent(view);

            fetch(url, { credentials: 'same-origin' })
                .then(function (res) {
                    if (!res.ok) {
                        throw new Error('HTTP ' + res.status);
                    }
                    return res.json();
                })
                .then(function (data) {
                    if (detailHeading) {
                        detailHeading.textContent =
                            data.title || (view === 'prediction' ? '予想' : '出走表');
                    }
                    detailBody.innerHTML = data.html || '';
                    appendAfterFreeCta(data.html || '');
                    stepDetail.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                })
                .catch(function () {
                    detailBody.innerHTML =
                        '<p class="keiba-error">レース情報を読み込めませんでした。' +
                        '時間をおいて再度お試しください。</p>';
                });
        }

        trackButtons.forEach(function (btn) {
            btn.addEventListener('click', function () {
                selectTrack(btn.dataset.track);
            });
        });

        // レース番号ボタンは競馬場ごとに多数あるため、親要素で受ける（委譲）。
        stepRaces.addEventListener('click', function (event) {
            var button = event.target.closest('.keiba-race-btn');
            if (button) {
                selectRace(button);
            }
        });

        // TOPページの「登録せずに本日の無料1レースを見る」は #free 付きで来る。
        // 鍵の外れたレースが1つだけ（＝未登録の閲覧者）なら、それを最初から開いておく。
        // 登録済みの方は全レースの鍵が外れているので、どれか1つに決められず何もしない。
        if (window.location.hash === '#free') {
            var unlocked = root.querySelectorAll('.keiba-race-btn:not(.is-locked)');
            var grid = unlocked.length === 1 ? unlocked[0].closest('.keiba-race-grid') : null;
            if (grid) {
                selectTrack(grid.dataset.track);
                selectRace(unlocked[0]);
                return;
            }
        }

        // 開催が1場だけなら、選ぶ手間を省いて最初から開いておく。
        if (trackButtons.length === 1) {
            selectTrack(trackButtons[0].dataset.track);
        }
    });
})();
