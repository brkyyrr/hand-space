# Hand Space

Ellerini kameraya göster, havada müzik çal. Gözlük veya özel donanım gerekmez; tarayıcı ve herhangi bir kamera yeter.

*[English](README.en.md)*

![Kameradaki ellerin üstünde ince iskelet ve havada duran küreler](docs/demo.gif)

## Esin kaynağı

Bu proje, **Ewan Qian**'ın **HAND / SPACE / OSC** çalışmasından esinlenildi:

- Repo: [ewanqian/performable-music](https://github.com/ewanqian/performable-music) ([ilgili klasör](https://github.com/ewanqian/performable-music/tree/main/spatial-playground/hand-osc-lab))
- Canlı sayfa: [HAND / SPACE / OSC](https://ewanqian.github.io/performable-music/spatial-playground/hand-osc-lab/)

İnce el iskeleti, eklem eksenleri ve havadaki üç küre fikri oradan geliyor. Özgün çalışma Meta Quest gibi gözlüklerde, WebXR ile çalışır. Hand Space aynı fikri sıradan bir kamerayla dener. Kodu baştan yazıldı, özgün repodan kod kopyalanmadı. İki proje arasında resmî bir bağ yoktur.

## Nasıl çalınır

| Hareket | Ses |
|---|---|
| İşaret parmağını bir küreye sok | Akor veya çan çalar |
| Başparmakla işaret parmağını birleştir | Ses sürer; elini yükseltince incelir, sağa götürünce parlaklaşır |
| Elini hızlandır | Ritimli tarzlarda davul ve bas katman katman açılır |
| Dur | Davul susar |

Dört tarz var: **çan**, **elektro**, **elektro + ritim** (124 BPM) ve **tekno** (132 BPM).

## Çalıştırma

[Python 3](https://www.python.org/downloads/) ve Chrome gerekir. Kurulacak paket yok.

Git kullanmıyorsan sayfanın üstündeki yeşil **Code** düğmesinden **Download ZIP**'i seç, arşivi aç ve o klasörde `python serve.py` çalıştır.

```
git clone https://github.com/brkyyrr/hand-space.git
cd hand-space
python serve.py
```

Windows'ta `baslat.bat` dosyasına çift tıklamak da yeter. Sayfa `http://localhost:8765` adresinde açılır.

Telefonunu (DroidCam gibi bir uygulamayla) veya aksiyon kameranı (USB webcam kipinde) da kullanabilirsin. DJI Osmo Action 6 Chrome'da çalıştı, Firefox'ta ise düz renk görüntü verdi.

### Kısayollar

| Tuş | İş |
|---|---|
| `T` | Ses tarzını değiştir |
| `A` | Kamera açısı: karşıdan / göz hizası |
| `R` | Küreleri ellerin uzaklığına hizala |
| `B` | Biçim: geniş / kare |
| `S` | Sesi aç / kapat |
| `K` | Karartmayı aç / kapat |
| `V` | Video kaydını başlat / bitir |

## Gizlilik

Kamera görüntüsü cihazında işlenir ve hiçbir yere gönderilmez. Sayfa yalnızca el takibi kitaplığını (jsDelivr) ve modelini (Google) indirir; bu yüzden açılışta internet gerekir.

## Nasıl çalışır

1. [MediaPipe Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker) her karede el başına 21 nokta bulur.
2. `js/hands.js` bunları 25 eklemli iskelete çevirir, titremeyi siler, sol ve sağ eli ayırır.
3. `js/zones.js` küreleri, `js/motion.js` elin hızını izler.
4. `js/audio.js` ve `js/electro.js` sesi Web Audio ile anında üretir; hazır ses dosyası yoktur.
5. `js/draw.js` iskeleti algılamanın yapıldığı karenin üstüne çizer, bu yüzden çizgiler elin gerisinde kalmaz.

Mantık testleri (Node.js gerekir): `npm test`

## Sınırlar

- Derinlik tek kameradan tahmin edilir; gözlük kadar kesin değildir.
- Küreler odaya değil, kameraya sabittir.
- Çok hızlı hareketlerde ve kadrajın kenarında iskelet kısa süre kaybolabilir.

## Lisans

Bu repodaki kod [MIT](LICENSE) lisanslıdır. MediaPipe Apache 2.0 lisanslıdır ve ayrı indirilir. Esin alınan çalışmanın hakları sahibine aittir.
