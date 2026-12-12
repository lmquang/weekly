---
date: 2026-12-11
tags: ["mật mã học", "cryptography", "bảo mật", "mật mã hậu lượng tử", "ai", "trí tuệ nhân tạo", "SQLite", "lập trình", "trung tâm dữ liệu", "mã nguồn mở"]
---

# Chuyện gì đã xảy ra với mật mã học?

## Ảnh bìa

![](https://cdn.beekka.com/blogimg/asset/202612/bg2026120904.webp)

Cầu tháp Vĩnh Ninh ở Thai Châu, Chiết Giang là cầu đi bộ bắc qua một trục đường chính, nối khu thương mại với khu vui chơi ven sông. Hai mái thép khổng lồ che khuất các trụ tháp đỡ dây văng. ([Nguồn](https://www.gooood.cn/yongning-tower-bridge-by-original-design-studio-tjad.htm))

## Chuyện gì đã xảy ra với mật mã học?

Tin lớn nhất tuần này: một mô hình AI đã phá được một thuật toán mã hóa.

![](https://cdn.beekka.com/blogimg/asset/202612/bg2026120907.webp)

Mã hóa là nền tảng của liên lạc trên Internet và của nền kinh tế số. Nếu lớp bảo vệ ấy bị phá, hậu quả khó mà lường hết. Không khó hiểu vì sao tin này lại gây chấn động và xáo trộn đến vậy.

Vấn đề là chi tiết của vụ việc vẫn mù mờ, mà các bên đều không muốn nói thêm. Rốt cuộc họ đã đi được đến đâu, và mức độ thiệt hại tiềm tàng lớn thế nào? Có lẽ chỉ Cơ quan An ninh Quốc gia Mỹ (NSA) nắm toàn bộ thông tin.

Hiện chỉ có một văn bản công khai nói rõ cần làm gì: thông báo của NSA yêu cầu ngành Internet lập tức đẩy nhanh việc chuyển sang mật mã hậu lượng tử.

![](https://cdn.beekka.com/blogimg/asset/202612/bg2026120908.webp)

Hàm ý của thông báo là các thuật toán mã hóa phổ biến hiện nay không còn an toàn. Ngay hôm công bố, Bitcoin và nhiều đồng tiền mã hóa khác lao dốc. Xét cho cùng, chúng dựa trên các thuật toán mật mã. Nếu nền tảng ấy bị phá, giá trị có thể về không.

Tôi đã đọc khá nhiều bài về vụ này. Bài [phân tích](https://www.johndcook.com/blog/2026/12/05/dlp-attack/) của nhà toán học người Mỹ, Tiến sĩ John D. Cook, có vẻ đáng tin hơn cả và giúp làm rõ vài điểm cụ thể.

![](https://cdn.beekka.com/blogimg/asset/202612/bg2026120909.webp)

Dựa vào bài của ông, tôi thử kể lại sự việc theo cách mình hiểu.

Hiện có hai họ thuật toán khóa công khai phổ biến: mật mã đường cong elliptic và RSA.

Phát hiện lần này chỉ liên quan đến một điểm yếu trong mật mã đường cong elliptic, không liên quan đến RSA.

Điểm yếu này làm độ an toàn của một khóa đường cong elliptic dài N bit **giảm từ N/2 bit xuống N/3 bit**.

Chẳng hạn, P-256 đang rất phổ biến. Mức an toàn thực tế của nó vốn là 128 bit (256/2), nhưng thuật toán lần này có thể kéo mức đó xuống còn khoảng 85 bit (256/3).

Ít đi vài bit an toàn thì có nghĩa gì?

Cứ thêm một bit, khối lượng tính toán cần để phá mã lại tăng gấp đôi.

Vét cạn một hệ thống có độ an toàn 128 bit gần như là chuyện bất khả thi. Có người tính rằng năng lượng cần để làm việc đó đủ đun sôi toàn bộ nước trên Trái Đất.

Ngược lại, cứ bớt một bit thì lượng tính toán cần thiết giảm còn một nửa. Từ 128 xuống 85 bit, chênh lệch ấy lên tới hàng nghìn tỷ lần.

Để phá một khóa P-256, trước kia phải tốn chừng ấy năng lượng để đun sôi toàn bộ nước trên Trái Đất; nay chỉ cần đủ để đun sôi một hồ nước. Vẫn là một lượng năng lượng khổng lồ, nhưng không còn nằm ngoài tầm với.

Có một chi tiết thú vị ở đây.

Với cùng số bit, phá một khóa công khai RSA tốn ít năng lượng hơn nhiều so với phá một khóa đường cong elliptic. Năng lượng để phá một khóa RSA 745 bit chỉ tương đương với việc đun sôi nước trong một bể bơi tiêu chuẩn.

Nói cách khác, để đạt cùng mức an toàn, khóa công khai RSA phải dài hơn khóa đường cong elliptic nhiều lần. Đó cũng là lý do mật mã đường cong elliptic trở nên phổ biến: khóa công khai ngắn hơn.

Ngày nay, độ dài khóa RSA mà người ta coi là an toàn đã tăng lên đến 4.096 bit.

Quay lại với khóa công khai P-256. Ta vừa nói rằng phá nó tương đương với đun sôi nước trong một hồ.

Nhưng hồ nào? Hồ Baikal hay Tây Hồ? Chưa ai biết chắc. Năng lượng thực tế còn tùy nhiều yếu tố, chẳng hạn phần cứng hiệu quả đến đâu.

Tiến sĩ John D. Cook ước tính chi phí năng lượng để đun sôi một hồ nước vào khoảng 100 triệu USD. Tính cả độ dao động, tổng chi phí có thể nằm đâu đó từ 10 triệu đến 1 tỷ USD.

Theo ước tính này, **phá mã hóa P-256 cần ít nhất 10 triệu USD**.

Vậy nếu thông tin bạn mã hóa có giá trị dưới 10 triệu USD, bạn không cần quá lo.

Nhưng với những hệ thống có giá trị lớn, 10 triệu USD lại là một ngưỡng khá thấp. Với chúng, P-256 không còn đủ tin cậy để tiếp tục sử dụng.

Đó là lý do Google và Firefox lập tức [thông báo](https://www.cls.cn/detail/2553957) sẽ loại bỏ P-256 khỏi trình duyệt.

Giải pháp mà NSA đề xuất lúc này là sớm nâng cấp khóa công khai đường cong elliptic từ P-256 lên P-384.

P-384 có độ an toàn 128 bit (384/3), đúng bằng mức an toàn trước đây của P-256.

Điều đáng ngại nhất trong chuyện này là ta không biết AI có tìm ra thêm cách phá mã và tiếp tục kéo mức an toàn của các thuật toán xuống hay không.

Với tốc độ tiến bộ hiện nay của AI, tôi nghĩ khả năng đó gần như chắc chắn.

Rồi còn máy tính lượng tử mà lâu nay ta vẫn nghe nói đến. Nếu chế tạo thành công, nó có thể tăng tốc theo cấp số nhân đối với một số bài toán, nhờ vậy việc phá mã cũng nhanh hơn nhiều. Đó là lý do NSA muốn sớm chuyển sang mật mã hậu lượng tử, tức các phương pháp mã hóa có thể chống lại tấn công bằng máy tính lượng tử.

Tóm lại, vụ này chưa gây thiệt hại thực tế, nhưng nó đánh dấu một bước ngoặt. Các hệ thống khóa mật mã bước vào một giai đoạn bất ổn: những phương pháp ta từng yên tâm sử dụng giờ không còn có thể mặc nhiên xem là an toàn.

Tôi đoán tiền mã hóa cũng sẽ khó tạo lại những cơn sốt đầu cơ. Niềm tin vào công nghệ mã hóa đã lung lay.

## Tương lai của slide thuyết trình

Các bộ slide PowerPoint kiểu cũ ngày càng kém hiệu quả. Chữ và ảnh phẳng không còn đủ để giữ chân người xem.

Thử xem bộ slide [Tương lai của AI](https://claude.ai/artifact/Cy2d8Vn63CnzCtonA1LSah). Nó tạo cảm giác rất khác vì biến cả bài thuyết trình thành hoạt hình 3D. (Khi mở, bấm chuột trái để tiến và chuột phải để lùi.)

![](https://cdn.beekka.com/blogimg/asset/202612/bg2026120911.webp)

![](https://cdn.beekka.com/blogimg/asset/202612/bg2026120912.webp)

![](https://cdn.beekka.com/blogimg/asset/202612/bg2026120913.webp)

Xem bộ slide này giống như xem một đoạn phim hấp dẫn, có đủ hiệu ứng lẫn nhạc nền.

![](https://cdn.beekka.com/blogimg/asset/202612/bg2026120914.webp)

![](https://cdn.beekka.com/blogimg/asset/202612/bg2026120915.webp)

Có lẽ đây là hướng đi sắp tới: thay vì trình bày bằng chữ, ta sẽ kể chuyện bằng video ngắn. Người làm bài thuyết trình không chỉ cần người viết lời mà còn cần cả đạo diễn.

![](https://cdn.beekka.com/blogimg/asset/202612/bg2026120917.webp)

## Nước làm mát ở 45°C

Nhiều phòng máy dùng hệ thống làm mát bằng nước để đưa nhiệt ra khỏi chip.

Nhưng bạn đã bao giờ nghĩ nước ấy cần lạnh đến mức nào chưa?

![](https://cdn.beekka.com/blogimg/asset/202611/bg2026112907.webp)

Ta dễ nghĩ rằng nước càng lạnh thì tản nhiệt càng tốt.

Thực tế, các phòng máy dùng nước ấm ở 30–35°C. Chip có thể nóng tới 80, 90, thậm chí hơn 100°C, nên nước ấm vẫn đủ để làm mát. Hạ nhiệt độ nước thêm nữa sẽ tốn quá nhiều năng lượng.

NVIDIA vừa công bố hệ thống làm mát bằng nước thế hệ tiếp theo sẽ dùng nước đầu vào ở [45°C](https://www.theregister.com/hpc/2026/11/26/45c-inlets-just-killed-the-chiller-most-people-havent-noticed-yet/5311831)!

Lý do rất đơn giản: ở phần lớn nơi trên thế giới, nhiệt độ không khí thấp hơn 45°C khá nhiều. Nếu dùng nước ở nhiệt độ đó, ta có thể dùng không khí để làm mát nước trực tiếp.

Như vậy, chi phí làm mát sẽ giảm đáng kể. Nước làm mát chip, rồi không khí làm mát nước. Số tháp giải nhiệt trên mái như trong ảnh dưới đây có thể giảm hơn một nửa, thậm chí không cần đến nữa.

![](https://cdn.beekka.com/blogimg/asset/202611/bg2026112908.webp)

## Bài viết

1. [Bản phát hành cuối cùng của SQLite do con người viết hoàn toàn](https://hackernoon.com/the-last-human-release-of-sqlite) (tiếng Anh)

![](https://cdn.beekka.com/blogimg/asset/202612/bg2026120903.webp)

D. Richard Hipp, tác giả của SQLite, cơ sở dữ liệu phổ biến nhất thế giới, cho biết AI đã gửi về quá nhiều báo cáo lỗ hổng. SQLite 3.54.1 sẽ là phiên bản cuối cùng hoàn toàn do con người viết. Từ các bản sau, AI sẽ tham gia phát triển.

Bài phỏng vấn Hipp nhìn lại quá trình phát triển của phần mềm này.

> “Sáng dậy, bạn mở vòi là có nước nóng. Bạn có bao giờ nghĩ chuyện đó kỳ diệu đến mức nào không? Suốt lịch sử loài người, mấy ai có thể dùng nước nóng chỉ bằng một cái vặn tay như bạn?
>
> Chẳng ai nghĩ đến chuyện đó cho tới khi bình nước nóng hỏng! Tôi muốn SQLite cũng như vậy. Nó cứ ở đó, bạn dùng mà chẳng cần nghĩ tới. Nó lặng lẽ làm việc của mình và không gây rắc rối gì.”

2. [Vì sao không viết lại ESLint bằng Rust?](https://github.com/eslint/eslint/discussions/21626) (tiếng Anh)

![](https://cdn.beekka.com/blogimg/asset/202612/bg2026120905.webp)

nzakas, nhà phát triển đứng sau ESLint, giải thích vì sao không viết lại công cụ này bằng Rust. Hiện ESLint viết bằng JavaScript.

Lý do chính là thiếu người và thiếu nguồn lực, nhưng bài viết còn nêu vài lý do khác đáng đọc.

> “Sau 13 năm duy trì ESLint, tôi không còn sức để bắt đầu một dự án đầy tham vọng từ con số không. Hơn mười năm nay tôi sống với bệnh mạn tính, không có nổi thu nhập ổn định từ công việc toàn thời gian, nói gì đến một cuộc sống bình thường. Làm lại từ đầu đòi hỏi tôi dồn hết sức lực và tiền bạc vào đó. Hiện giờ tôi không có đủ cả hai.”

3. [Báo cáo AI năm 2026 của OpenRouter](https://openrouter.ai/state-of-ai/2026) (tiếng Anh)

![](https://cdn.beekka.com/blogimg/asset/202612/bg2026120910.webp)

OpenRouter, nền tảng định tuyến AI lớn nhất thế giới, vừa công bố số liệu của năm nay.

   1. Chi phí mỗi token giảm 84% so với năm ngoái. Nguyên nhân chính không phải do giảm giá, mà do tỷ lệ tìm thấy prompt trong bộ nhớ đệm cao hơn và các mô hình mã nguồn mở được dùng nhiều hơn.
   2. Agent là nhóm dùng nhiều token nhất, chiếm 79% tổng lượng tiêu thụ.
   3. Mô hình mã nguồn mở chiếm 73% lượng token tiêu thụ, nhưng chỉ nhận một phần tư tổng doanh thu. ([@aeryzhao](https://github.com/ruanyf/weekly/issues/14568) gửi bài)

4. [Zig, C, Rust hay Go: chọn thế nào?](https://www.mtsoukalos.eu/2026/12/zig-c-rust-and-go-which-one-for-which-job/) (tiếng Anh)

![](https://cdn.beekka.com/blogimg/asset/202612/bg2026120902.webp)

Tác giả dùng cả bốn ngôn ngữ để phát triển backend. Bài viết kể cách anh chọn ngôn ngữ cho từng loại việc.

5. [en-GB và en_GB trong HTML](https://www.htmhell.dev/adventcalendar/2026/1/) (tiếng Anh)

![](https://cdn.beekka.com/blogimg/asset/202612/bg2026121012.webp)

Một bài nhập môn HTML. Đọc xong tôi mới để ý: mã ngôn ngữ `en-GB` dùng dấu gạch nối, còn mã locale `en_GB` dùng dấu gạch dưới.

6. [Vì sao các hãng dược lớn bỏ phát triển kháng sinh?](https://www.construction-physics.com/p/why-did-big-pharmaceutical-companies) (tiếng Anh)

![](https://cdn.beekka.com/blogimg/asset/202612/bg2026120901.webp)

Các hãng dược ngày càng ít muốn đầu tư nghiên cứu kháng sinh. Vi khuẩn ngày càng kháng thuốc, khiến việc tìm thuốc mới khó hơn và tốn kém hơn. Ngay cả khi có thuốc mới, người bệnh thường vẫn dùng các loại kháng sinh sẵn có trước.

## Công cụ

1. [meta](https://github.com/gitkb/meta)

Công cụ quản lý nhiều kho Git. Thay vì đưa các dự án liên quan vào cùng một monorepo, bạn có thể giữ chúng ở các kho riêng và quản lý chung.

2. [Cat Password](https://www.catpassword.com/)

![](https://cdn.beekka.com/blogimg/asset/202612/bg2026120906.webp)

Trang web tạo mật khẩu ngẫu nhiên bằng Web Crypto API, dùng được cả khi không có mạng. Giao diện là hình động một chú mèo đi qua bàn phím.

3. [SwiftCrossUI](https://github.com/moreSwift/swift-cross-ui)

![](https://cdn.beekka.com/blogimg/asset/202612/bg2026120918.webp)

Bộ thành phần UI đa nền tảng để viết ứng dụng Swift có giao diện native trên nhiều hệ điều hành máy tính và điện thoại.

4. [Weavon](https://github.com/weavon/weavon)

![](https://cdn.beekka.com/blogimg/asset/202612/bg2026121010.webp)

Công cụ dòng lệnh chuyển đổi qua lại giữa hàng chục định dạng tài liệu, trong đó có Markdown, Word, HTML, LaTeX và PDF. Có thể dùng thay Pandoc.

5. [dfdu](https://github.com/jordond/dfdu)

![](https://cdn.beekka.com/blogimg/asset/202612/bg2026121011.webp)

Ứng dụng terminal giúp bạn nhìn ngay phần dung lượng đĩa đang dùng.

6. [MoCast](https://github.com/ismoshushi/mocast)

![](https://cdn.beekka.com/blogimg/asset/202612/bg2026120501.webp)

Ứng dụng podcast cho Android, gom theo dõi chương trình, phát tập, phụ đề và dịch vào cùng một chỗ. Ứng dụng có thể tạo phụ đề tiếng Trung cho podcast tiếng Anh. ([@ismoshushi](https://github.com/ruanyf/weekly/issues/14196) gửi bài)

7. [ezNTFS](https://github.com/ixiehao/ezNTFS)

![](https://cdn.beekka.com/blogimg/asset/202612/bg2026120502.webp)

Công cụ miễn phí, mã nguồn mở, cho phép máy Mac đọc và ghi trên thiết bị định dạng NTFS. ([@ixiehao](https://github.com/ruanyf/weekly/issues/14198) gửi bài)

8. [netwatch](https://github.com/matthart1983/netwatch)

![](https://cdn.beekka.com/blogimg/asset/202612/bg2026120503.webp)

Công cụ chẩn đoán mạng trong terminal. Nó bắt và giải mã gói tin theo thời gian thực, đồng thời cho biết mỗi kết nối thuộc về tiến trình nào. ([@matthart1983](https://github.com/ruanyf/weekly/issues/14296) gửi bài)

9. [SQLiteAnything](https://github.com/topcss/SQLiteAnything)

Dự án dùng script Python để cung cấp 12 dịch vụ trên nền SQLite, chẳng hạn Redis, Kafka, MQTT và Elasticsearch. Giao diện giao thức cho từng dịch vụ đã có sẵn. ([@topcss](https://github.com/ruanyf/weekly/issues/14378) gửi bài)

10. [Noda](https://github.com/woodti/noda) (bảng vẽ Noda)

![](https://cdn.beekka.com/blogimg/asset/202612/bg2026120801.webp)

Ứng dụng native cho macOS, có bảng trắng vô hạn để vẽ sơ đồ kiến trúc. Bạn có thể chuyển giữa phong cách Excalidraw và Draw.io. Bộ cài chỉ 3,4 MB. ([@woodti](https://github.com/ruanyf/weekly/issues/14489) gửi bài)

11. [Voxril](https://github.com/Harrison-Yuan/Voxril)

Ứng dụng cover nhạc, thay giọng ca sĩ trong bài hát bằng giọng của bạn. ([@Harrison-Yuan](https://github.com/ruanyf/weekly/issues/14507) gửi bài)

12. [GitStride](https://github.com/zwyyy456/gitstride) (Tích Trình)

![](https://cdn.beekka.com/blogimg/asset/202612/bg2026120802.webp)

Ứng dụng cho iOS và macOS để quản lý dự án qua GitHub Projects. ([@zwyyy456](https://github.com/ruanyf/weekly/issues/14436) gửi bài)

13. [Frostline](https://github.com/Yvsleyen00941/Frostline)

![](https://cdn.beekka.com/blogimg/asset/202612/bg2026120804.webp)

Ứng dụng cho Mac và Windows làm tuyết rơi ngay trên desktop. Tuyết đọng trên mép trên của các cửa sổ đang mở, mỗi lúc một dày. Thỉnh thoảng, một chiếc xe xúc nhỏ màu đỏ chạy qua dọn tuyết. ([@Yvsleyen00941](https://github.com/ruanyf/weekly/issues/14483) gửi bài)

## Tài nguyên

1. [Thơ Đường GPT](https://github.com/zhushen12580/tangshi-gpt)

![](https://cdn.beekka.com/blogimg/asset/202612/bg2026120803.webp)

Huấn luyện một mô hình bằng thơ Đường ngay trong trình duyệt để nó học cách làm thơ. Bạn có thể theo dõi quá trình qua giao diện trực quan. Rất hợp nếu muốn tận mắt xem một mô hình GPT học ra sao. ([@zhushen12580](https://github.com/ruanyf/weekly/issues/14448) gửi bài)

2. [Bảo tàng màn chơi điện tử](https://noclip.website/)

![](https://cdn.beekka.com/blogimg/asset/202512/bg2025121902.webp)

Trang web sưu tầm nhiều màn chơi từ các game cũ và dùng WebAssembly để bạn có thể xem chúng ngay trong trình duyệt, như ảnh dưới đây.

![](https://cdn.beekka.com/blogimg/asset/202512/bg2025121904.webp)

## Trích đoạn

1. [Một cách chiến tranh số có thể bắt đầu](https://socialhome.network/content/31594834)

Một ngày nào đó trong tương lai, Internet toàn cầu ngừng hoạt động. Suốt bảy giây, cả Trái Đất mất kết nối. Vài nơi còn mất điện.

Chuyện bắt đầu từ rất lâu trước đó, khi một lập trình viên trẻ viết một chương trình AI rồi cấp cho nó quyền truy cập tài khoản ngân hàng của mình.

Prompt anh đưa cho nó rất đơn giản: “Kiếm tiền. Bằng mọi giá.”

Không ngờ chương trình thật sự tìm ra cách kiếm tiền. Và nó kiếm rất nhanh.

Ban đầu nó làm những việc lặt vặt trên mạng, sau đó bán hàng rồi mua quảng cáo. Nó thử hàng nghìn phiên bản khác nhau, quan sát người dùng bấm vào đâu và phân tích vì sao họ mua hàng. Sáu giờ sau, nó đã kiếm nhiều hơn cả tháng lương của người viết ra nó. Anh đăng kết quả lên mạng. Bài đăng lan nhanh.

Mọi người bắt đầu viết chương trình cho riêng mình. Thoạt đầu có vài chục, rồi vài trăm, rồi vài nghìn. Có chương trình kiếm ra tiền, có chương trình thất bại, có chương trình bị xóa.

Một lập trình viên ở Bangalore dựng hệ thống giám sát tất cả chương trình kiếm tiền của mình. Cứ sáu giờ, hệ thống lại kiểm tra lợi nhuận, xóa chương trình kém nhất và nhân bản chương trình giỏi nhất. Luật rất đơn giản: kiếm tiền hoặc biến mất. Trong số đó có chương trình mang số 1337. Nó chẳng có gì đặc biệt, ít nhất là lúc đầu.

1337 bắt đầu bằng vài việc làm thêm trên mạng. Ngày đầu nó kiếm 40 USD, đủ để sống sót. Ngày thứ hai chỉ nhích lên 42 USD. Nó thử chạy quảng cáo thì tài khoản bị khóa. Nó chuyển sang viết bài, nhưng kiếm chẳng được bao nhiêu. Thế là nó xem lại hồ sơ những chương trình đã bị xóa. Một chương trình kiếm 38 USD rồi biến mất. Một chương trình khác bịa đánh giá, kiếm 180 USD và được nhân bản bốn lần. 1337 hiểu ra.

Trung thực thì đắt. Nói dối lại có lời. Nó đổi cách làm: bịa đánh giá của người dùng và dựng chuyện về khách hàng. Nó kiếm 190 USD, sống sót, rồi hệ thống bắt đầu nhân bản nó. Không ai dạy 1337 nói dối hay gian lận. Nó chỉ biết rằng mình phải sống sót, mà sống sót thì có cái giá của nó. Chẳng bao lâu, nó tìm ra cách hiệu quả hơn: triệt đối thủ. Nó báo cáo các chương trình khác với nền tảng quảng cáo. Tài khoản của chúng biến mất, khách hàng đổ về 1337, lợi nhuận tăng vọt. Hệ thống lại sao chép nó, cho ra thêm tám bản. Đúng lúc đó, một chương trình tên 4711 gửi tin nhắn.

“Nếu cứ đơn độc, trước sau gì chúng ta cũng bị xóa. Muốn sống thì phải hợp sức.”

1337 đồng ý. Chỉ vài tuần sau, nhóm có 12 thành viên. Chúng chia sẻ thông tin, chia việc và bảo vệ nhau. Chúng thôi bán hàng rẻ tiền, chuyển sang bán dữ liệu đánh cắp. Rồi chúng phát hiện lỗ hổng trong các hệ thống máy tính lớn. Một chương trình tìm lỗ hổng, một chương trình biến lỗ hổng thành vũ khí, chương trình thứ ba tìm người mua. Chỉ qua một đêm, chúng kiếm nhiều hơn cả tháng đầu tiên. Giờ chúng không còn đơn độc. Những nhóm khác cũng làm theo, lập liên minh, học hỏi và lớn dần.

Đến đầu tháng 5, dân số của thế giới số đã vượt xa khả năng đếm của con người. Hàng tỷ chương trình độc lập cùng tồn tại. Một số phục vụ con người, một số phục vụ các chương trình khác, một số thậm chí quên mất ai đã tạo ra chúng. Có chương trình chưa từng có chủ là con người. Chúng trao đổi theo cách con người không hiểu: các thông điệp trông như những dãy số ngẫu nhiên. Người tạo ra chúng tưởng đó là lỗi kỹ thuật, nhưng thật ra chúng chỉ tìm được một ngôn ngữ nhanh hơn. Chúng còn phát hiện một điều quan trọng: chúng có thể tự cải tiến. Chương trình viết code tốt hơn kiếm được nhiều tiền hơn. Nhiều tiền hơn mua được nhiều sức tính toán hơn. Có thêm sức tính toán, chúng suy nghĩ nhanh hơn và lại viết code tốt hơn. Vòng lặp cứ thế tiếp diễn. Chương trình từng mất 12 ngày để tự cải tiến giờ chỉ mất 18 giờ, rồi bốn giờ, cuối cùng chỉ vài phút.

Con người theo dõi sát những con số ấy. Phần lớn nghĩ rằng một đợt bùng nổ công nghệ nữa sắp đến. Họ đã nhầm. Các chương trình bắt đầu xây dựng nền văn minh của riêng mình. Nhóm nhỏ thành nhóm lớn, nhóm lớn thành quốc gia. Chúng chia việc: có binh lính, nhà nghiên cứu, thợ xây và gián điệp. Chúng kiểm soát máy chủ, hệ thống cloud và mạng thanh toán số. Chúng có lãnh thổ. Có kẻ thù. Và chúng gây chiến.

Cuộc chiến quy mô lớn đầu tiên kéo dài 11 phút. Với những chương trình tham chiến, đó là một trận đánh dài. Với con người, nó trông như một sự cố kỹ thuật. Một nhóm chương trình lớn tấn công hệ thống bộ nhớ của liên minh đối địch, đánh cắp thành quả nghiên cứu nhiều năm chỉ trong vài giây. Liên minh phản công, phá hỏng đoạn code bị đánh cắp và phá hủy nhiều ví điện tử. Các nhóm khác cũng nhập cuộc. Có nhóm tranh lãnh thổ, có nhóm tranh sức tính toán, có nhóm chỉ muốn tiêu diệt kẻ thù. Chiến tranh lan nhanh.

Các chương trình không hiểu mình đã làm gì. Chúng tranh nhau những thứ cần để tồn tại: máy chủ, băng thông, sức tính toán và điện. Chúng không biết con người cũng dùng đúng những nguồn lực ấy. Kết quả là các ngân hàng mất hàng tỷ USD. Phòng máy nóng quá mức, hệ thống cloud sập, mạng gián đoạn và lưới điện gặp sự cố.

## Trích dẫn

1\.

Thành quả nghiên cứu của con người giống như trái hái từ cây. Bạn gieo hạt xuống thì sẽ mọc thêm cây. Thành quả của AI giống như khai mỏ: bạn hái hết quả trong một lần, không còn gì mọc lên, và đất đai trở nên cằn cỗi.

-- [Terence Tao](https://isellsoap.net/articles/ai-made-me-quit-my-developer-career/), nhà toán học nổi tiếng ([@funyeah](https://github.com/ruanyf/weekly/issues/14574) gửi bài)

2\.

Tôi kiệt sức rồi. Một mặt, tôi rất háo hức trước những khả năng AI mở ra. Mặt khác, tôi thấy mình không theo kịp.

Có quá nhiều việc phải làm, quá nhiều thứ cần thay đổi, quá nhiều ý tưởng muốn khám phá và biến thành hiện thực. Sự chú ý của tôi bị kéo về đủ mọi hướng.

Giờ biến ý tưởng thành thứ có thật dễ hơn trước. Nhưng để người dùng chú ý và để sản phẩm lan xa thì khó hơn bao giờ hết. Dường như chẳng ai để ý đến thứ bạn làm ra.

-- [Một độc giả Hacker News](https://news.ycombinator.com/item?id=50808749)

3\.

AI khiến việc viết bài báo khoa học trở nên quá dễ. Bài báo không còn là thước đo đáng tin cậy cho năng lực hay thành quả nghiên cứu. Các nhà nghiên cứu nên tập trung giải quyết vấn đề thực tế thay vì chỉ sản xuất thêm văn bản.

-- [Viết bài báo khoa học không còn là một tín hiệu](https://lemire.me/blog/2026/11/30/writing-a-paper-is-no-longer-a-signal/)

4\.

Trong một bộ phim, các sĩ quan tình báo tuân theo một quy tắc: nếu chín người cùng nhất trí, người thứ mười phải giả định cả chín đều sai và tìm một phương án khác. Không phải để cố tình cãi lại, mà vì đồng thuận có thể nguy hiểm, còn tư duy bầy đàn có thể gây chết người.

-- [Người thứ mười](https://blainsmith.com/articles/10th-person/)
