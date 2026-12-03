# Fourier Series — Lecture Notes (demo material)

> Demo content written for SÉANCE. Not an official course document.

## 1. Periodic functions

A function $f$ is periodic with period $T$ if $f(t + T) = f(t)$ for all $t$. The fundamental angular frequency is $\omega_0 = \frac{2\pi}{T}$.

## 2. The trigonometric Fourier series

Any piecewise-smooth periodic function can be written as

$$
f(t) = a_0 + \sum_{n=1}^{\infty} \left( a_n \cos(n\omega_0 t) + b_n \sin(n\omega_0 t) \right)
$$

with coefficients

$$
a_0 = \frac{1}{T}\int_0^T f(t)\,dt, \qquad a_n = \frac{2}{T}\int_0^T f(t)\cos(n\omega_0 t)\,dt, \qquad b_n = \frac{2}{T}\int_0^T f(t)\sin(n\omega_0 t)\,dt.
$$

## 3. Orthogonality

The coefficient formulas work because sines and cosines of different harmonics are orthogonal over one period:

$$
\int_0^T \cos(m\omega_0 t)\cos(n\omega_0 t)\,dt = 0 \quad (m \neq n).
$$

## 4. Symmetry shortcuts

- Even functions ($f(-t) = f(t)$) have $b_n = 0$.
- Odd functions ($f(-t) = -f(t)$) have $a_0 = a_n = 0$.

## 5. Worked example: square wave

For a square wave of amplitude $A$ that is odd about the origin,

$$
f(t) = \frac{4A}{\pi} \sum_{k=0}^{\infty} \frac{\sin\big((2k+1)\omega_0 t\big)}{2k+1}.
$$

Only odd harmonics appear, and their amplitudes fall as $1/n$.

## 6. Gibbs phenomenon

Near a jump discontinuity the partial sums overshoot by about 9% of the jump, and the overshoot does not shrink as more terms are added; it only narrows.

## 7. Parseval's theorem

The average power equals the sum of the powers of the harmonics:

$$
\frac{1}{T}\int_0^T |f(t)|^2\,dt = a_0^2 + \frac{1}{2}\sum_{n=1}^{\infty}\left(a_n^2 + b_n^2\right).
$$
