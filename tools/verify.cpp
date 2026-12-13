// c++ -O3 -std=c++17 -pthread tools/verify.cpp -o verify
// Read one or more whitespace-separated frames: n k x1 y1 ... xk yk.
// Coordinates are zero-based. Return 1 on the first malformed or invalid set.
#include <algorithm>
#include <atomic>
#include <charconv>
#include <cstdint>
#include <iostream>
#include <stdexcept>
#include <string>
#include <thread>
#include <utility>
#include <vector>

using Point = std::pair<int, int>;
using std::runtime_error;

static std::string show(Point p) {
    return "(" + std::to_string(p.first) + "," + std::to_string(p.second) + ")";
}

static int read_int() {
    std::string token;
    std::cin.width(16);
    if (!(std::cin >> token)) throw runtime_error("expected another integer");
    int v;
    const char* end = token.data() + token.size();
    auto result = std::from_chars(token.data(), end, v);
    if (token.size() == 16 || result.ec != std::errc{} || result.ptr != end)
        throw runtime_error("invalid integer: " + token);
    return v;
}

static void verify(int n, std::vector<Point>& p) {
    const int k = int(p.size());
    std::sort(p.begin(), p.end());
    auto triple = [&](int i, int j, int l) {
        return "collinear: " + show(p[i]) + " " + show(p[j]) + " " + show(p[l]);
    };
    for (int j = 1; j < k; ++j) {
        if (p[j-1] == p[j]) throw runtime_error("duplicate: " + show(p[j]));
        if (j >= 2 && p[j-2].first == p[j].first)
            throw runtime_error(triple(j-2, j-1, j));
    }
    if (k < 3) return;

    // The leftmost point of every nonvertical triple sees the same rational
    // slope twice. Hash slopes modulo a prime larger than every positive dx.
    // Equal slopes hash alike. Every collision is tested by integer products
    // of absolute value < 10^12, so even modular aliases are harmless.
    constexpr uint32_t prime = 2147483647;
    std::vector<uint32_t> inverse(n+1);
    inverse[1] = 1;
    for (uint32_t dx = 2; dx <= uint32_t(n); ++dx)
        inverse[dx] = prime - uint64_t(prime / dx) * inverse[prime % dx] % prime;

    size_t capacity = 8;
    while (capacity < 3u * k) capacity *= 2;
    struct Slot { int epoch = 0, index = 0; };
    std::atomic<int> next{0};
    std::atomic<bool> stop{false};
    std::string error[2];

    auto scan = [&](int t) {
        std::vector<Slot> table(capacity);
        while (!stop.load()) {
            const int first = next.fetch_add(32);
            if (first >= k-2) return;
            for (int i = first; i < std::min(k-2, first+32); ++i) {
                const auto [x, y] = p[i];
                // Each pivot gets its own epoch, avoiding table clearing.
                for (int j = i+1; j < k; ++j) {
                    const int dx = p[j].first - x, dy = p[j].second - y;
                    if (!dx) continue;  // vertical triples checked above
                    const uint32_t num = dy < 0 ? prime - uint32_t(-dy) : uint32_t(dy);
                    const uint32_t h = uint64_t(num) * inverse[dx] % prime;
                    size_t a = (h ^ (h >> 14)) & (capacity-1);
                    while (table[a].epoch == i+1) {
                        const int l = table[a].index;
                        if (int64_t(dx) * (p[l].second-y) == int64_t(dy) * (p[l].first-x)) {
                            error[t] = triple(i, l, j);
                            stop.store(true);
                            return;
                        }
                        a = (a+1) & (capacity-1);
                    }
                    table[a] = {i+1, j};
                }
            }
        }
    };
    if (k < 1024) scan(0);
    else {
        std::thread second(scan, 1);
        scan(0);
        second.join();
    }
    for (const auto& msg : error) if (!msg.empty()) throw runtime_error(msg);
}

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);
    int frame = 0;
    try {
        while (std::cin >> std::ws && !std::cin.eof()) {
            ++frame;
            const int n = read_int(), k = read_int();
            if (n < 1 || n > 1000000) throw runtime_error("n outside 1..1000000");
            if (k < 0 || k > 2*n) throw runtime_error("k outside 0..2n");
            std::vector<Point> p(k);
            for (auto& q : p) {
                q = {read_int(), read_int()};
                if (q.first < 0 || q.first >= n || q.second < 0 || q.second >= n)
                    throw runtime_error("outside board: " + show(q));
            }
            verify(n, p);
            std::cout << "OK " << n << " " << k << std::endl;
        }
        if (std::cin.bad()) throw runtime_error("input error");
        if (!frame) throw runtime_error("no frames");
    } catch (const std::exception& e) {
        std::cerr << "FAIL frame " << frame << ": " << e.what() << '\n';
        return 1;
    }
}
